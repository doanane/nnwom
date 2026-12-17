"""The rules that decide when "Follow the singing" moves to the next slide.

They are plain JavaScript (frontend/operator/panels/followmatch.js), tested by
running backend/tests/follow_match.mjs with Node. Skipped where Node is missing.
"""

import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).with_name("follow_match.mjs")


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is not installed")
def test_follow_rules():
    done = subprocess.run(
        ["node", str(SCRIPT)], capture_output=True, text=True, timeout=30
    )
    assert done.returncode == 0, done.stdout + done.stderr
