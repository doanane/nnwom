"""Name a song from a few seconds of its sound, as Shazam does.

A recording the church gives (the song's own audio file) is turned into
"fingerprints": the loudest points of its spectrogram, paired with the points
that follow them, each pair packed into one number. A few seconds heard through
a microphone are turned into the same kind of numbers; the song whose numbers
agree at one single moment of the recording is the song that was heard.

Only songs whose recording was given can be named: there is nothing to compare
with otherwise. A live band is not the recording, so it is rarely matched.
"""

from __future__ import annotations

import io
import wave
from collections import Counter, defaultdict

import numpy as np

from app.core.db import Database

RATE = 11_025  # every sound is brought to this rate, mono
WINDOW = 1024  # samples in one slice of the sound (93 ms)
HOP = 512  # a slice every 46 ms
LOW_HZ, HIGH_HZ = 200, 4_000  # where voices and instruments are
NEAR_BINS, NEAR_FRAMES = 25, 15  # a peak is the loudest of this much around it
NEAR_SECOND = 31  # frames: the moment a peak is compared with
QUIETER_DB = 25  # a peak may be this much quieter than the loudest nearby
FAN = 4  # peaks each peak is paired with
MIN_GAP, MAX_GAP = 2, 96  # frames between a peak and the peaks it is paired with
MAX_SECONDS = 10 * 60  # longer recordings are cut here
MIN_VOTES = 9  # pairs that must agree on one moment
CLEAR_WIN = 2.0  # the best song needs this many times the votes of the next
MIN_CLIP_SECONDS = 2.0


class SoundError(ValueError):
    pass


def read_wav(data: bytes) -> np.ndarray:
    """Mono samples at RATE (floats from -1 to 1) from a WAV file."""
    try:
        with wave.open(io.BytesIO(data)) as wav:
            channels, width, rate = wav.getnchannels(), wav.getsampwidth(), wav.getframerate()
            raw = wav.readframes(wav.getnframes())
    except (wave.Error, EOFError) as error:
        raise SoundError(f"Not a WAV sound: {error}") from error
    if width == 2:
        samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
    elif width == 1:
        samples = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128) / 128
    elif width == 4:
        samples = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2**31
    else:
        raise SoundError("This kind of WAV sound is not supported.")
    if channels > 1:
        samples = samples[: len(samples) // channels * channels]
        samples = samples.reshape(-1, channels).mean(axis=1)
    if rate != RATE and len(samples):
        if rate > RATE:  # average first, so high sounds do not fold down
            width_ = max(1, round(rate / RATE))
            kernel = np.ones(width_, dtype=np.float32) / width_
            samples = np.convolve(samples, kernel, mode="same")
        count = int(len(samples) * RATE / rate)
        samples = np.interp(
            np.linspace(0, len(samples) - 1, count), np.arange(len(samples)), samples
        ).astype(np.float32)
    return samples[: MAX_SECONDS * RATE]


def _local_max(grid: np.ndarray, size: int, axis: int) -> np.ndarray:
    """The largest value within `size` of each place, along one axis."""
    half = size // 2
    pad = [(0, 0), (0, 0)]
    pad[axis] = (half, half)
    padded = np.pad(grid, pad, mode="constant", constant_values=-np.inf)
    windows = np.lib.stride_tricks.sliding_window_view(padded, size, axis=axis)
    return windows.max(axis=-1)


def peaks(samples: np.ndarray) -> list[tuple[int, int]]:
    """(frame, frequency bin) of the loudest points of the sound, in time order."""
    if len(samples) < WINDOW * 2:
        return []
    samples = samples - samples.mean()
    top = np.abs(samples).max()
    if top < 1e-4:
        return []
    samples = samples / top  # quiet and loud recordings look alike
    frames = 1 + (len(samples) - WINDOW) // HOP
    index = np.arange(WINDOW)[None, :] + HOP * np.arange(frames)[:, None]
    sliced = samples[index] * np.hanning(WINDOW)[None, :]
    power = np.abs(np.fft.rfft(sliced, axis=1))
    low, high = int(LOW_HZ * WINDOW / RATE), int(HIGH_HZ * WINDOW / RATE)
    grid = 20 * np.log10(power[:, low:high] + 1e-9)
    near = _local_max(_local_max(grid, NEAR_BINS, axis=1), NEAR_FRAMES, axis=0)
    # Not far below the loudest point of the moment (a second either side), so
    # the hiss between notes makes no peaks, whatever the volume.
    loudest = _local_max(grid.max(axis=1, keepdims=True), NEAR_SECOND, axis=0)
    found_frames, found_bins = np.nonzero((grid >= near) & (grid > loudest - QUIETER_DB))
    order = np.argsort(found_frames, kind="stable")
    return list(zip(found_frames[order].tolist(), (found_bins[order] + low).tolist(), strict=True))


def hashes(found: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """(number, frame) pairs: each peak with the peaks that follow it."""
    out: list[tuple[int, int]] = []
    for at, (frame, freq) in enumerate(found):
        taken = 0
        for later in found[at + 1 :]:
            gap = later[0] - frame
            if gap < MIN_GAP:
                continue
            if gap > MAX_GAP or taken >= FAN:
                break
            # Frequencies and gaps are kept coarse, so a little noise does not
            # change the number.
            number = ((freq >> 1) << 14) | ((later[1] >> 1) << 6) | (gap >> 1)
            out.append((number, frame))
            taken += 1
    return out


def fingerprint(wav: bytes) -> list[tuple[int, int]]:
    return hashes(peaks(read_wav(wav)))


class FingerprintStore:
    """The fingerprints of the recordings the church gave, kept with the songs."""

    def __init__(self, db: Database) -> None:
        self._db = db

    def add(self, song_id: str, wav: bytes) -> dict:
        samples = read_wav(wav)
        pairs = hashes(peaks(samples))
        if len(pairs) < 50:
            raise SoundError("That recording has too little sound to be recognised.")
        with self._db.transaction():
            self._db.execute("DELETE FROM fingerprints WHERE song_id = ?", [song_id])
            self._db.execute_many(
                "INSERT INTO fingerprints (hash, song_id, t) VALUES (?, ?, ?)",
                [(number, song_id, frame) for number, frame in pairs],
            )
            self._db.execute(
                "INSERT INTO song_recordings (song_id, hashes, seconds) VALUES (?, ?, ?) "
                "ON CONFLICT (song_id) DO UPDATE SET hashes = excluded.hashes, "
                "seconds = excluded.seconds",
                [song_id, len(pairs), len(samples) / RATE],
            )
        return {"hashes": len(pairs), "seconds": round(len(samples) / RATE, 1)}

    def remove(self, song_id: str) -> None:
        with self._db.transaction():
            self._db.execute("DELETE FROM fingerprints WHERE song_id = ?", [song_id])
            self._db.execute("DELETE FROM song_recordings WHERE song_id = ?", [song_id])

    def info(self, song_id: str) -> dict | None:
        row = self._db.query_one(
            "SELECT hashes, seconds FROM song_recordings WHERE song_id = ?", [song_id]
        )
        return None if row is None else {"hashes": row["hashes"], "seconds": row["seconds"]}

    def count(self) -> int:
        return self._db.query_one("SELECT COUNT(*) AS n FROM song_recordings")["n"]

    def match(self, wav: bytes) -> dict | None:
        """The song heard in a clip: {song_id, votes, at} (at: seconds into the
        recording), or None when no song stands out."""
        samples = read_wav(wav)
        if len(samples) < MIN_CLIP_SECONDS * RATE or not self.count():
            return None
        heard: dict[int, list[int]] = defaultdict(list)
        for number, frame in hashes(peaks(samples)):
            heard[number].append(frame)
        votes: dict[str, Counter] = defaultdict(Counter)
        numbers = list(heard)
        for start in range(0, len(numbers), 500):
            chunk = numbers[start : start + 500]
            marks = ",".join("?" * len(chunk))
            for row in self._db.query(
                f"SELECT hash, song_id, t FROM fingerprints WHERE hash IN ({marks})", chunk
            ):
                for frame in heard[row["hash"]]:
                    votes[row["song_id"]][row["t"] - frame] += 1
        scored = []
        for song_id, offsets in votes.items():
            # A clip starts between two slices: neighbours count together.
            best_offset, best = max(
                ((o, c + offsets.get(o - 1, 0) + offsets.get(o + 1, 0)) for o, c in offsets.items()),
                key=lambda pair: pair[1],
            )
            scored.append((best, song_id, best_offset))
        if not scored:
            return None
        scored.sort(reverse=True)
        best, song_id, offset = scored[0]
        second = scored[1][0] if len(scored) > 1 else 0
        if best < MIN_VOTES or best < CLEAR_WIN * second:
            return None
        return {"song_id": song_id, "votes": best, "at": max(0, offset) * HOP / RATE}
