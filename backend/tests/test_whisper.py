"""Offline listening, with a pretend model (no sound is processed)."""

import io
import time
import wave
from types import SimpleNamespace

import pytest

from app.listening.whisper import BadClip, Whisper, WhisperUnavailable, read_samples

pytest.importorskip("numpy", reason="Whisper is not installed")


def make_clip(seconds: float = 1.0, rate: int = 16_000, channels: int = 1) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as clip:
        clip.setnchannels(channels)
        clip.setsampwidth(2)
        clip.setframerate(rate)
        clip.writeframes(b"\x00\x20" * int(rate * seconds) * channels)
    return out.getvalue()


CLIP = make_clip()


def segment(text: str, silence: float = 0.1, certainty: float = -0.3):
    return SimpleNamespace(text=text, no_speech_prob=silence, avg_logprob=certainty)


class FakeModel:
    def __init__(self, *segments):
        self.segments, self.asked = segments, {}

    def transcribe(self, audio, **options):
        self.asked = options
        return iter(self.segments), None


def whisper_with(tmp_path, model) -> Whisper:
    whisper = Whisper(tmp_path)
    whisper._model = model
    return whisper


def test_words_are_joined_and_noise_dropped(tmp_path):
    model = FakeModel(
        segment(" way maker "),
        segment("Thank you."),
        segment("made up in silence", silence=0.9, certainty=-1.4),
        segment("pure guesswork", certainty=-1.6),
        segment("See you in the next video!"),
        segment("miracle worker"),
    )
    whisper = whisper_with(tmp_path, model)
    assert whisper.transcribe(CLIP, "en") == "way maker miracle worker"
    assert model.asked["language"] == "en"
    assert model.asked["vad_filter"] is False


@pytest.mark.parametrize(
    ("rate", "channels"), [(16_000, 1), (48_000, 2), (22_050, 1), (8_000, 1)]
)
def test_any_wav_becomes_16k_mono(rate, channels):
    samples = read_samples(make_clip(2.0, rate, channels))
    assert abs(len(samples) - 32_000) <= 2
    assert abs(float(samples[100]) - 0.25) < 0.001


def test_broken_clip_refused(client, app, tmp_path):
    app.state.services.whisper = whisper_with(tmp_path, FakeModel())
    with pytest.raises(BadClip):
        read_samples(b"RIFF junk")
    response = client.post("/api/listen/transcribe", content=b"RIFF0000WAVEjunk")
    assert response.status_code == 422


def test_a_blink_of_sound_is_ignored(tmp_path):
    model = FakeModel(segment("ghost"))
    assert whisper_with(tmp_path, model).transcribe(make_clip(0.1)) == ""


def test_not_installed(tmp_path):
    whisper = Whisper(tmp_path)
    assert whisper.available() is False
    with pytest.raises(WhisperUnavailable):
        whisper.transcribe(CLIP)
    whisper.warm_up()  # does nothing


def test_engine_choice(client, app, tmp_path):
    engines = client.get("/api/listen/engines").json()
    assert (engines["engine"], engines["whisper_installed"]) == ("browser", False)
    ready = whisper_with(tmp_path, FakeModel())
    ready.available = lambda: True
    app.state.services.whisper = ready
    assert client.get("/api/listen/engines").json()["engine"] == "whisper"
    client.patch("/api/settings", json={"listen_engine": "browser"})
    assert client.get("/api/listen/engines").json()["engine"] == "browser"


def test_transcribe_route(client, app, tmp_path):
    model = FakeModel(segment("yeda wo ase"))
    app.state.services.whisper = whisper_with(tmp_path, model)
    response = client.post("/api/listen/transcribe", content=CLIP)
    assert response.json() == {"text": "yeda wo ase"}
    client.patch("/api/settings", json={"whisper_language": "auto"})
    client.post("/api/listen/transcribe", content=CLIP)
    assert model.asked["language"] is None


def test_transcribe_without_whisper(client):
    response = client.post("/api/listen/transcribe", content=CLIP)
    assert response.status_code == 503
    assert "Settings" in response.json()["detail"]
    assert client.post("/api/listen/transcribe", content=b"no").status_code == 422


class FakeReply:
    def __init__(self, body: bytes) -> None:
        self._body, self.headers = io.BytesIO(body), {"Content-Length": str(len(body))}

    def read(self, n: int = -1) -> bytes:
        return self._body.read(n)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_the_speech_model_is_fetched_on_first_use(tmp_path):
    files = {"config.json": b"{}", "tokenizer.json": b"{}", "vocabulary.txt": b"a", "model.bin": b"x" * 5000}
    whisper = Whisper(tmp_path / "data")
    whisper._open = lambda url, method="GET": FakeReply(files[url.rsplit("/", 1)[1]])
    assert not whisper.available()
    assert whisper.download() is True
    for _ in range(100):
        if not whisper.progress["running"]:
            break
        time.sleep(0.05)
    assert whisper.progress["error"] == ""
    assert whisper.progress["done"] == whisper.progress["total"] == sum(map(len, files.values()))
    assert (whisper.folder / "model.bin").read_bytes() == files["model.bin"]
    assert not list(whisper.folder.glob("*.part"))


def test_a_failed_download_leaves_no_half_model(tmp_path):
    whisper = Whisper(tmp_path)

    def broken(url, method="GET"):
        raise OSError("no internet")

    whisper._open = broken
    whisper.download()
    for _ in range(100):
        if not whisper.progress["running"]:
            break
        time.sleep(0.05)
    assert "internet" in whisper.progress["error"]
    assert not (whisper.folder / "model.bin").exists()


def test_a_model_that_came_with_the_app_is_used_first(tmp_path):
    bundled = tmp_path / "program" / "whisper-base"
    bundled.mkdir(parents=True)
    (bundled / "model.bin").write_bytes(b"x")
    assert Whisper(tmp_path / "data", bundled=tmp_path / "program").folder == bundled
    assert Whisper(tmp_path / "data", bundled=tmp_path / "none").folder == tmp_path / "data" / "whisper-base"
