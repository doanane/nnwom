"""A fingerprint of the program code.

Used to notice that files were updated while an older copy is still running.
"""

import hashlib
from pathlib import Path

from app import __version__, paths

APP = Path(__file__).resolve().parents[1]


def code_version() -> str:
    if paths.INSTALLED:
        return __version__  # the installed program cannot change while running
    digest = hashlib.sha256()
    for path in sorted(APP.rglob("*.py")):
        digest.update(path.relative_to(APP).as_posix().encode())
        # Line endings differ between computers; ignore them.
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
    return digest.hexdigest()[:12]
