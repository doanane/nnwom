import importlib.util
from pathlib import Path

from app.main import create_app
from tests.conftest import add_song, open_client
from tests.test_look import upload

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "copy_to_app.py"


def load_script():
    spec = importlib.util.spec_from_file_location("copy_to_app", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_songs_and_pictures_move_into_the_app(tmp_path, empty_dir):
    source, target = tmp_path / "old", tmp_path / "app"
    with open_client(create_app(source, empty_dir)) as client:
        add_song(client, "Title: Mine\n\nline\n")
        picture = upload(client)
    with open_client(create_app(target, empty_dir)) as client:
        add_song(client, "Title: Replaced\n\nline\n")
    assert load_script().copy_data(source, target) == 1
    with open_client(create_app(target, empty_dir)) as client:
        assert [s["title"] for s in client.get("/api/songs").json()] == ["Mine"]
        assert client.get(picture["url"]).status_code == 200
    assert len(list((target / "backups").glob("replaced-*.db"))) == 1
