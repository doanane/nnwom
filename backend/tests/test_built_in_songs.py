"""The hymns that come with Nnwom."""

import importlib.util
from pathlib import Path

from app.main import create_app
from tests.conftest import SEED, open_client

BUILD = Path(__file__).resolve().parents[2] / "packaging" / "build.py"


def built_in() -> tuple[str, ...]:
    spec = importlib.util.spec_from_file_location("build_script", BUILD)
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    return script.HYMNS


def test_every_built_in_hymn_is_public_domain_and_loads(data_dir, tmp_path):
    folder = tmp_path / "built-in"
    folder.mkdir()
    for name in built_in():
        (folder / name).write_bytes((SEED / name).read_bytes())
    with open_client(create_app(data_dir, folder)) as client:
        songs = client.get("/api/songs").json()
        assert len(songs) == len(built_in()) == 15
        for summary in songs:
            song = client.get(f"/api/songs/{summary['id']}").json()
            assert song["credit"] == "Public domain", song["title"]
            assert song["slides"] and not song["unknown_order"], song["title"]
