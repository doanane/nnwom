"""Put the web app together: its parts, routes, files and error messages."""

import asyncio
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles

from app import paths
from app.api import assistant, bible, listening, live, look, messages, remote, schedule, screens, songs, system
from app.api.errors import add_error_messages
from app.services import Services

# Windows sometimes reports .js files as plain text, which stops ES modules.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("font/ttf", ".ttf")

ROUTERS = (
    songs.router,
    bible.router,
    messages.router,
    assistant.router,
    schedule.router,
    live.router,
    look.router,
    look.public,
    listening.router,
    system.router,
    remote.router,
    screens.router,
)


def quiet_disconnects(loop: asyncio.AbstractEventLoop, context: dict) -> None:
    """Windows prints a long, harmless error when a screen drops a video
    part-way. Leave that out of the log; report everything else."""
    if not isinstance(context.get("exception"), ConnectionResetError):
        loop.default_exception_handler(context)


def create_app(data_dir: Path | None = None, seed_dir: Path | None = None) -> FastAPI:
    data = data_dir or paths.DATA
    # Tests pass their own seed folder and get no catalog.
    catalog = paths.CATALOG if seed_dir is None else None
    backgrounds = paths.BACKGROUNDS if seed_dir is None else None
    library = paths.LIBRARY if seed_dir is None else None
    bible = paths.BIBLE if seed_dir is None else None
    s = Services(data, seed_dir or paths.SEED, paths.MODELS, catalog, backgrounds, library, bible)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        loop = asyncio.get_running_loop()
        loop.set_exception_handler(quiet_disconnects)
        s.hub.bind(loop)
        yield
        s.db.close()

    app = FastAPI(title="Nnwom", lifespan=lifespan, docs_url=None, redoc_url=None)
    app.state.services = s
    for router in ROUTERS:
        app.include_router(router)
    # Pages ask for their files under /static; they live in the frontend folder.
    app.mount("/static", StaticFiles(directory=paths.FRONTEND), name="static")
    add_error_messages(app)

    @app.middleware("http")
    async def no_stale_files(request: Request, call_next):
        # Always check for newer files, so an update shows up at once.
        response = await call_next(request)
        response.headers.setdefault("Cache-Control", "no-cache")
        return response

    return app
