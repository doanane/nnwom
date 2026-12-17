"""Turn problems into short messages the operator can act on."""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.library.parser import ParseError
from app.library.songs import SongNotFound
from app.listening.online import OnlineError
from app.listening.whisper import BadClip, WhisperUnavailable
from app.presentation.media import MediaNotFound, UnsupportedMedia
from app.presentation.setlists import SetlistNotFound
from app.presentation.themes import ThemeInUse, ThemeNotFound

# problem: (HTTP status, message). None keeps the problem's own words.
PROBLEMS: dict[type[Exception], tuple[int, str | None]] = {
    ParseError: (422, None),
    UnsupportedMedia: (422, None),
    ThemeInUse: (422, None),
    BadClip: (422, None),
    OnlineError: (502, None),
    WhisperUnavailable: (503, None),
    ThemeNotFound: (404, "That item no longer exists."),
    MediaNotFound: (404, "That item no longer exists."),
    SongNotFound: (404, "That song no longer exists."),
    SetlistNotFound: (404, "That setlist item no longer exists."),
}


def add_error_messages(app: FastAPI) -> None:
    for problem, (status, message) in PROBLEMS.items():

        def answer(_: Request, error: Exception, status=status, message=message):
            return JSONResponse({"detail": message or str(error)}, status_code=status)

        app.add_exception_handler(problem, answer)
