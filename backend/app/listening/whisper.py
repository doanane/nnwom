"""Optional offline listening with OpenAI's Whisper (the faster-whisper library).

Turns a few seconds of sound into words, on this laptop, without internet.
Install once with install-listening.bat. The rest of Nnwom works without it.

    python -m app.listening.whisper download     fetch the speech model
"""

import argparse
import io
import logging
import threading
import urllib.request
import wave
from importlib.util import find_spec
from pathlib import Path
from typing import Any

from app import paths

DEFAULT_MODEL = "base"
RATE = 16_000  # samples per second the model expects
# Things the model "hears" in silence or pure music.
_PHANTOMS = frozenset({"you", "thank you.", "."})
_VIDEO_TALK = (
    "thanks for watching",
    "thank you for watching",
    "next video",
    "subscribe",
)
# The speech model is fetched the first time it is wanted, so the installer stays small.
MODEL_FILES = ("config.json", "tokenizer.json", "vocabulary.txt", "model.bin")  # model.bin last
MODEL_URL = "https://huggingface.co/Systran/faster-whisper-{model}/resolve/main/{file}"
LEAST_CERTAIN = -1.35  # average log-probability below this is guesswork

log = logging.getLogger(__name__)


def _is_words(text: str, silence: float, certainty: float) -> bool:
    lower = text.lower()
    if not text or lower in _PHANTOMS or any(t in lower for t in _VIDEO_TALK):
        return False
    if certainty < LEAST_CERTAIN:
        return False
    return not (silence > 0.6 and certainty < -0.8)


class WhisperUnavailable(RuntimeError):
    pass


class BadClip(ValueError):
    pass


def read_samples(wav: bytes) -> Any:
    """The sound in a 16-bit WAV clip, as the numbers the model wants.

    Read here rather than by the Whisper library, whose audio reader does not
    work with every version of the PyAV package.
    """
    import numpy  # installed together with Whisper

    try:
        with wave.open(io.BytesIO(wav)) as clip:
            width, channels = clip.getsampwidth(), clip.getnchannels()
            rate = clip.getframerate()
            frames = clip.readframes(clip.getnframes())
    except (wave.Error, EOFError) as error:
        raise BadClip("The sound clip could not be read.") from error
    if width != 2 or not rate:
        raise BadClip("The sound clip must be 16-bit.")
    audio = numpy.frombuffer(frames, numpy.int16).astype(numpy.float32) / 32768
    if channels > 1:
        audio = audio[: len(audio) // channels * channels]
        audio = audio.reshape(-1, channels).mean(axis=1)
    if rate != RATE and len(audio):
        wanted = numpy.arange(0, len(audio), rate / RATE)
        audio = numpy.interp(wanted, numpy.arange(len(audio)), audio)
    return audio.astype(numpy.float32)


def _open(url: str, method: str = "GET"):
    request = urllib.request.Request(url, method=method, headers={"User-Agent": "Nnwom"})
    return urllib.request.urlopen(request, timeout=30)


class Whisper:
    def __init__(self, models: Path, model: str = DEFAULT_MODEL, bundled: Path | None = None) -> None:
        """`models` is where a downloaded model is kept. `bundled` is a read-only
        folder that may already hold one (a full installer, or an offline pack)."""
        self.model = model
        self._home = models / f"whisper-{model}"
        self._bundled = bundled / f"whisper-{model}" if bundled else None
        self._model: Any = None
        self._lock = threading.Lock()  # one transcription at a time
        self._open = _open
        self._dl_lock = threading.Lock()
        self.progress: dict[str, Any] = {"running": False, "done": 0, "total": 0, "error": ""}

    @property
    def folder(self) -> Path:
        if self._bundled and (self._bundled / "model.bin").is_file():
            return self._bundled
        return self._home

    def available(self) -> bool:
        return (
            find_spec("faster_whisper") is not None
            and (self.folder / "model.bin").is_file()
        )

    def can_download(self) -> bool:
        return find_spec("faster_whisper") is not None

    def download(self) -> bool:
        """Fetch the speech model in the background. False if it is already coming."""
        with self._dl_lock:
            if self.progress["running"]:
                return False
            self.progress = {"running": True, "done": 0, "total": 0, "error": ""}
        threading.Thread(target=self._download, daemon=True).start()
        return True

    def _download(self) -> None:
        try:
            self._home.mkdir(parents=True, exist_ok=True)
            urls = [MODEL_URL.format(model=self.model, file=name) for name in MODEL_FILES]
            sizes = []
            for url in urls:
                with self._open(url, "HEAD") as head:
                    sizes.append(int(head.headers.get("Content-Length") or 0))
            self.progress["total"] = sum(sizes)
            for name, url, size in zip(MODEL_FILES, urls, sizes):
                part = self._home / (name + ".part")
                got = 0
                with self._open(url) as response, part.open("wb") as out:
                    while chunk := response.read(1 << 20):
                        out.write(chunk)
                        got += len(chunk)
                        self.progress["done"] += len(chunk)
                if size and got != size:
                    part.unlink(missing_ok=True)
                    raise OSError(f"{name} did not download completely.")
                part.replace(self._home / name)
            self._model = None
        except (OSError, ValueError) as error:
            log.warning("Speech model download failed: %s", error)
            self.progress["error"] = "Could not download the speech model. Check the internet and try again."
        finally:
            self.progress["running"] = False

    def status(self) -> dict[str, Any]:
        return {
            "installed": self.available(),
            "can_download": self.can_download(),
            "megabytes": 145,
            **self.progress,
        }

    def _load(self) -> Any:
        if self._model is None:
            if not self.available():
                raise WhisperUnavailable(
                    "The offline speech model is not on this laptop yet. Download it in Settings, under Listening."
                )
            from faster_whisper import WhisperModel

            self._model = WhisperModel(
                str(self.folder), device="cpu", compute_type="int8", cpu_threads=4
            )
        return self._model

    def warm_up(self) -> None:
        """Load the model now, so the first words come sooner."""
        with self._lock:
            if self.available():
                self._load()

    def transcribe(self, wav: bytes, language: str | None = "en") -> str:
        """The words in a WAV clip. `language` None lets the model guess."""
        with self._lock:
            model = self._load()
            audio = read_samples(wav)
            if len(audio) < RATE // 3:
                return ""
            segments, _ = model.transcribe(
                audio,
                language=language,
                beam_size=2,
                temperature=0.0,
                condition_on_previous_text=False,
                without_timestamps=True,
                vad_filter=False,  # a voice filter would throw away singing
            )
            heard = [
                s.text.strip()
                for s in segments
                if _is_words(s.text.strip(), s.no_speech_prob, s.avg_logprob)
            ]
        text = " ".join(heard)
        # Helps to tell a quiet microphone from unclear words. No words are kept.
        loudest = float(abs(audio).max())
        log.info("Listening: loudest %.3f, %d words", loudest, len(text.split()))
        return text


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.listening.whisper")
    parser.add_argument("action", choices=["download"])
    parser.add_argument("--model", default=DEFAULT_MODEL, help="base or small")
    parser.add_argument("--data-dir", type=Path)
    args = parser.parse_args()
    from faster_whisper.utils import download_model

    data = args.data_dir or paths.DATA
    folder = Whisper(data / "models", args.model).folder
    print(f"Downloading the {args.model} speech model to {folder} ...")
    download_model(args.model, output_dir=str(folder))
    print("Done. Offline listening is ready.")


if __name__ == "__main__":
    main()
