"""Finding songs online and hearing words from the singing."""

import logging
import threading

from fastapi import HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app.api import operator_router
from app.core.models import OnlineSearch, OnlineSong
from app.library.catalog import FOUND, name_score
from app.library.matching import (
    POSSIBLE,
    STRONG,
    best_line,
    confidence,
    score_match,
    song_from_lyrics,
)
from app.library.normalize import compact, normalize
from app.listening.fingerprint import SoundError
from app.listening.online import MIN_HEARD_SCORE
from app.presentation.live import SHOW
from app.services import Services, ServicesDep

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # AudD's limit
MOST_SAVED = 5
RECORDING_BYTES = 40 * 1024 * 1024  # 10 minutes of 11 kHz sound, with room to spare

log = logging.getLogger(__name__)
router = operator_router()


def _known_singers(s: Services) -> frozenset[str]:
    """Singers of the church's saved songs, so their other songs count as gospel."""
    singers = (compact(row["artist"] or "") for row in s.songs.summaries())
    return frozenset(name for name in singers if len(name) >= 5)


def _typed_ids(s: Services, text: str) -> list[str]:
    """Saved songs for typed words: by title and singer, then by title or lyrics.

    Spelling mistakes in the title or the singer's name are forgiven.
    """
    typed = set(normalize(text).split())
    if not typed:
        return []
    rows = s.songs.summaries()
    named = [
        row["id"]
        for row in rows
        if typed <= set(normalize(f"{row['title']} {row['artist'] or ''}").split())
    ]
    close = sorted(
        (
            (name_score(text, row["title"], row["artist"] or ""), row["id"])
            for row in rows
        ),
        reverse=True,
    )
    similar = [song_id for score, song_id in close if score >= FOUND][:MOST_SAVED]
    matched = s.search.search(text, s.settings.get("three_as_e"))
    return list(dict.fromkeys(named + similar + [m["song_id"] for m in matched]))


def _saved_songs(s: Services, text: str, heard: bool) -> list[dict]:
    """Saved songs that match typed words, or words heard from the singing."""
    ids = [] if heard else _typed_ids(s, text)
    if not ids:
        # Many words, some perhaps wrong: look for short pieces of them.
        heard = heard or len(text.split()) > 3
        ids = s.search.candidates_for_heard(text) if heard else []
    results = []
    for song_id in ids:
        song = s.songs.get(song_id).song
        lyrics = "\n".join(line for part in song.sections for line in part.lines)
        score = score_match(text, song.title, lyrics)
        if heard and score < MIN_HEARD_SCORE:
            continue
        if not heard:
            name = normalize(f"{song.title} {song.artist or ''}").split()
            named = set(normalize(text).split()) <= set(name)
            spelled = name_score(text, song.title, song.artist or "")
            if named:
                score = 100
            elif spelled >= FOUND:  # typed with a mistake or two
                score = spelled
            else:
                score = max(score, POSSIBLE)
        line, highlights = best_line(text, lyrics)
        results.append(
            {
                "source": "Your songs",
                "song_id": song_id,
                "title": song.title,
                "artist": song.artist or "",
                "lyrics": lyrics,
                "score": score,
                "confidence": confidence(score),
                "line": line,
                "highlights": highlights,
            }
        )
    return sorted(results, key=lambda r: -r["score"])[:MOST_SAVED]


DECISIVE = 55  # a score that, alone at the top, is enough to name the song
LEAD = 20  # how far ahead of every other song it must be


def _clear_winner(results: list[dict]) -> None:
    """Make a song that is far ahead of all others a sure match.

    Heard words are often partly wrong, which keeps a right song below "strong".
    When no other song comes close, it is still the right one.
    """
    if not results:
        return
    top = max(results, key=lambda r: r["score"])
    rivals = [
        r["score"] for r in results if compact(r["title"]) != compact(top["title"])
    ]
    if top["score"] >= DECISIVE and max(rivals, default=0) <= top["score"] - LEAD:
        for r in results:
            if compact(r["title"]) == compact(top["title"]):
                r["score"] = max(r["score"], STRONG)
                r["confidence"] = confidence(r["score"])


@router.post("/online/search")
def online_search(body: OnlineSearch, s: ServicesDep):
    token = s.settings.get("audd_token")
    saved = [] if body.source == "online" else _saved_songs(s, body.text, body.heard)
    if body.source == "saved":
        answer = {"results": [], "problems": []}
    else:
        spend = token if body.paid else ""
        answer = s.online.search(
            body.text, body.heard, spend, _known_singers(s), body.everything
        )
    answer["results"] = saved + answer["results"]
    if body.heard:
        _clear_winner(answer["results"])
    answer["audd"] = bool(token)  # whether "Ask AudD" can be offered
    return answer


@router.get("/gospel/status")
def gospel_status(s: ServicesDep):
    return s.gospel.status()


@router.post("/gospel/download")
def gospel_download(s: ServicesDep):
    """Start saving the lyrics of the catalog's songs (runs in the background)."""
    s.gospel.start()
    return s.gospel.status()


@router.post("/gospel/stop")
def gospel_stop(s: ServicesDep):
    s.gospel.stop()
    return s.gospel.status()


@router.post("/online/use")
def use_online_song(body: OnlineSong, s: ServicesDep):
    """Show a found song on screen, save it, or both."""
    credit = f"Found online ({body.source})" if body.source else "Found online"
    song = song_from_lyrics(body.title, body.artist, body.lyrics, credit)
    if not song.sections:
        raise HTTPException(422, "These lyrics are empty.")
    song_id = s.songs.find_copy(song)
    if song_id is None:
        song_id = s.songs.create(song, temporary=not body.save)
        if body.save:
            s.hub.publish({"type": "songs"})
    elif body.save:
        s.save_song(song_id)
    if body.show:
        s.live.set_live(song_id, 0, "operator", **SHOW)
    return s.song_detail(song_id)


async def _sound_clip(request: Request, limit: int = MAX_AUDIO_BYTES) -> bytes:
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > limit:
            raise HTTPException(413, "The sound clip is too long.")
    if not (data[:4] == b"RIFF" and data[8:12] == b"WAVE"):
        raise HTTPException(422, "Send the sound as a WAV clip.")
    return bytes(data)


@router.get("/listen/engines")
def listen_engines(s: ServicesDep):
    installed = s.whisper.available()
    wanted = s.settings.get("listen_engine")
    use_whisper = installed and wanted != "browser"
    if use_whisper:
        # Load the model in the background so the first words come sooner.
        threading.Thread(target=s.whisper.warm_up, daemon=True).start()
    return {
        "engine": "whisper" if use_whisper else "browser",
        "whisper_installed": installed,
        "audd": bool(s.settings.get("audd_token")),
        "recordings": s.fingerprints.count(),
        "mic": s.settings.get("listen_mic"),
        # Edge's speech service is the more accurate one when online.
        "browser_ok": wanted != "whisper",
    }


@router.get("/listen/model")
def listen_model(s: ServicesDep):
    """The offline speech model: here, or how far its download has got."""
    return s.whisper.status()


@router.post("/listen/model/download")
def listen_model_download(s: ServicesDep):
    if not s.whisper.can_download():
        raise HTTPException(409, "Offline listening is not part of this copy of Nnwom.")
    s.whisper.download()
    return s.whisper.status()


@router.post("/listen/transcribe")
async def transcribe(request: Request, s: ServicesDep):
    """Words heard in a clip, using Whisper on this laptop."""
    clip = await _sound_clip(request)
    language = s.settings.get("whisper_language")
    text = await run_in_threadpool(
        s.whisper.transcribe, clip, None if language == "auto" else language
    )
    return {"text": text}


@router.post("/listen/recognize")
async def recognize(request: Request, s: ServicesDep):
    """Name a recording with AudD (optional, needs the church's token)."""
    clip = await _sound_clip(request)
    return await run_in_threadpool(
        s.online.recognize, clip, s.settings.get("audd_token")
    )


def _saved_result(s: Services, song_id: str, votes: int) -> dict:
    song = s.songs.get(song_id).song
    return {
        "source": "Your songs",
        "song_id": song_id,
        "title": song.title,
        "artist": song.artist or "",
        "lyrics": "\n".join(line for part in song.sections for line in part.lines),
        "score": 100,
        "confidence": "recording",
        "line": "",
        "highlights": [],
        "votes": votes,
    }


@router.post("/listen/fingerprint")
async def fingerprint_clip(request: Request, s: ServicesDep):
    """Name a song from a few seconds of its recording, if its recording was given."""
    clip = await _sound_clip(request)
    try:
        found = await run_in_threadpool(s.fingerprints.match, clip)
    except SoundError as error:
        raise HTTPException(422, str(error)) from error
    if not found:
        return {"results": []}
    return {"results": [_saved_result(s, found["song_id"], found["votes"])], "at": found["at"]}


@router.get("/songs/{song_id}/recording")
def recording_info(song_id: str, s: ServicesDep):
    s.songs.get(song_id)
    return {"indexed": s.fingerprints.info(song_id)}


@router.post("/songs/{song_id}/recording")
async def add_recording(song_id: str, request: Request, s: ServicesDep):
    """Learn this song's recording (a WAV), so Listen can name the song."""
    s.songs.get(song_id)
    clip = await _sound_clip(request, limit=RECORDING_BYTES)
    try:
        info = await run_in_threadpool(s.fingerprints.add, song_id, clip)
    except SoundError as error:
        raise HTTPException(422, str(error)) from error
    return {"indexed": info}


@router.delete("/songs/{song_id}/recording", status_code=204)
def forget_recording(song_id: str, s: ServicesDep):
    s.songs.get(song_id)
    s.fingerprints.remove(song_id)
