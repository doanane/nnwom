from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
SEED_HYMNS = (
    "amazing-grace.txt",
    "blessed-assurance.txt",
    "what-a-friend-we-have-in-jesus.txt",
)

TWI_SONG = """\
Title: Yɛda wo ase
Language: twi, english
Order: V1 C V2 C

[Verse 1]
Yɛda wo ase, Awurade
Wo yɛ ɔsɔro Nyame
Na wo din so
Daa daa

[Chorus]
Hallelujah, Hallelujah
Ɔsɔro Nyame, yɛda wo ase

[Verse 2]
Mawu ƒe ŋkɔ
Ɖe ʋɔ ɣe
"""


def open_client(app, host: str = "127.0.0.1", base: str = "http://localhost"):
    return TestClient(app, base_url=base, client=(host, 50000))


@pytest.fixture
def data_dir(tmp_path):
    return tmp_path / "data"


@pytest.fixture
def hymn_dir(tmp_path):
    """Only the three seed hymns, so songs added to data/seed change no tests."""
    folder = tmp_path / "hymns"
    folder.mkdir()
    for name in SEED_HYMNS:
        (folder / name).write_bytes((SEED / name).read_bytes())
    return folder


@pytest.fixture
def empty_dir(tmp_path):
    folder = tmp_path / "no-seed"
    folder.mkdir()
    return folder


@pytest.fixture
def app(data_dir, empty_dir):
    return create_app(data_dir, empty_dir)


@pytest.fixture
def client(app):
    """The operator, on the laptop itself, with an empty library."""
    with open_client(app) as test_client:
        yield test_client


@pytest.fixture
def seeded(data_dir, hymn_dir):
    """The operator with the three seed hymns."""
    with open_client(create_app(data_dir, hymn_dir)) as test_client:
        yield test_client


def add_song(client, text: str = TWI_SONG, status: str = "approved") -> dict:
    response = client.post("/api/songs", json={"text": text, "status": status})
    assert response.status_code == 201, response.text
    return response.json()


def command(client, action: str, **extra) -> dict:
    response = client.post("/api/live", json={"action": action, **extra})
    assert response.status_code == 200, response.text
    return response.json()
