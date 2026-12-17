"""Optional offline listening with OpenAI's Whisper (the faster-whisper library).

Turns a few seconds of sound into words, on this laptop, without internet.
Install once with install-listening.bat. The rest of Nnwom works without it.

    python -m app.listening.whisper download     fetch the speech model
"""

import argparse
import io
import logging
import threading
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


class Whisper:
    def __init__(self, models: Path, model: str = DEFAULT_MODEL) -> None:
        self.folder = models / f"whisper-{model}"
        self._model: Any = None
        self._lock = threading.Lock()  # one transcription at a time

    def available(self) -> bool:
        return (
            find_spec("faster_whisper") is not None
            and (self.folder / "model.bin").is_file()
        )

    def _load(self) -> Any:
        if self._model is None:
            if not self.available():
                raise WhisperUnavailable(
                    "Offline listening is not installed. Run install-listening.bat."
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
