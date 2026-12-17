"""Naming a song from a few seconds of its recording."""

import io
import wave

import numpy as np
import pytest

from app.listening.fingerprint import RATE, SoundError, read_wav
from tests.conftest import add_song


def tune(seed: int, seconds: int = 60, rate: int = RATE) -> np.ndarray:
    """Plucked notes with overtones that die away, like a guitar."""
    rng = np.random.default_rng(seed)
    out = np.zeros(rate * seconds)
    at = 0.0
    while at < seconds - 1:
        pitch = rng.choice(np.arange(180, 1100, 5.0))
        t = np.arange(int(rng.uniform(0.3, 0.9) * rate)) / rate
        fade = np.exp(-t * rng.uniform(2, 6)) * (1 - np.exp(-t * 200))
        note = sum(np.sin(2 * np.pi * pitch * k * t + rng.uniform(0, 6)) / k for k in (1, 2, 3, 4))
        start = int(at * rate)
        out[start : start + len(t)] += (note * fade)[: len(out) - start] * rng.uniform(0.3, 1)
        at += rng.uniform(0.12, 0.45)
    return out / np.abs(out).max()


def wav(samples: np.ndarray, rate: int = RATE) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return buffer.getvalue()


def through_a_microphone(samples: np.ndarray, start: float, seconds: float, seed: int = 0):
    """A piece of the recording, quieter, with room noise, from an odd moment."""
    rng = np.random.default_rng(seed)
    piece = samples[int(start * RATE) : int((start + seconds) * RATE)] * 0.35
    return piece + rng.normal(0, 0.02, len(piece))


def two_songs(client):
    first = add_song(client, "Title: One\n\n[Verse 1]\nHello there\n")
    second = add_song(client, "Title: Two\n\n[Verse 1]\nOther words here\n")
    return first, second


def test_read_wav_resamples_to_one_rate():
    samples = read_wav(wav(tune(1, 5, 44_100), 44_100))
    assert abs(len(samples) - 5 * RATE) < 50


def test_not_a_wav_is_refused():
    with pytest.raises(SoundError):
        read_wav(b"RIFF....nope")


def test_a_clip_names_its_song(client):
    first, second = two_songs(client)
    a, b = tune(1), tune(2)
    for song, sound in ((first, a), (second, b)):
        added = client.post(f"/api/songs/{song['id']}/recording", content=wav(sound))
        assert added.status_code == 200 and added.json()["indexed"]["hashes"] > 100
    for start in (3.3, 21.7, 40.1):  # clips that start between two slices
        for song, sound in ((first, a), (second, b)):
            clip = wav(through_a_microphone(sound, start, 5))
            answer = client.post("/api/listen/fingerprint", content=clip).json()
            assert [r["song_id"] for r in answer["results"]] == [song["id"]]
            assert answer["results"][0]["confidence"] == "recording"
            assert abs(answer["at"] - start) < 0.3  # where in the song it was


def test_a_song_not_given_is_not_named(client):
    first, _ = two_songs(client)
    client.post(f"/api/songs/{first['id']}/recording", content=wav(tune(1)))
    other = wav(through_a_microphone(tune(99), 10, 5))
    assert client.post("/api/listen/fingerprint", content=other).json()["results"] == []
    noise = np.random.default_rng(5).normal(0, 0.2, RATE * 5)
    assert client.post("/api/listen/fingerprint", content=wav(noise)).json()["results"] == []


def test_silence_and_short_clips_name_nothing(client):
    first, _ = two_songs(client)
    client.post(f"/api/songs/{first['id']}/recording", content=wav(tune(1)))
    assert client.post("/api/listen/fingerprint", content=wav(np.zeros(RATE * 5))).json()["results"] == []
    short = wav(through_a_microphone(tune(1), 3, 1))
    assert client.post("/api/listen/fingerprint", content=short).json()["results"] == []


def test_a_recording_can_be_forgotten(client):
    first, _ = two_songs(client)
    client.post(f"/api/songs/{first['id']}/recording", content=wav(tune(1)))
    assert client.get(f"/api/songs/{first['id']}/recording").json()["indexed"]
    assert client.get("/api/listen/engines").json()["recordings"] == 1
    assert client.delete(f"/api/songs/{first['id']}/recording").status_code == 204
    assert client.get(f"/api/songs/{first['id']}/recording").json()["indexed"] is None
    clip = wav(through_a_microphone(tune(1), 5, 5))
    assert client.post("/api/listen/fingerprint", content=clip).json()["results"] == []


def test_a_recording_with_no_sound_is_refused(client):
    first, _ = two_songs(client)
    answer = client.post(f"/api/songs/{first['id']}/recording", content=wav(np.zeros(RATE * 5)))
    assert answer.status_code == 422
