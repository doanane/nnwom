"""Who may change things.

Everything that edits songs or settings is allowed only from the laptop itself.
Phones on the Wi-Fi may watch, and may change slides only with the remote PIN.
"""

import hmac
import time
from collections.abc import Callable
from ipaddress import ip_address
from urllib.parse import urlsplit

from fastapi import HTTPException, Request

LOOPBACK = {"127.0.0.1", "::1"}


def is_this_computer(request: Request) -> bool:
    client = request.client.host if request.client else ""
    server = (request.scope.get("server") or ("",))[0]
    if client not in LOOPBACK and client != server:
        return False
    # Guards against a web page that points its own domain name at this laptop.
    name = request.url.hostname or ""
    return name in LOOPBACK | {"localhost"} or (name == server and _is_address(name))


def _is_address(name: str) -> bool:
    try:
        ip_address(name)
    except ValueError:
        return False
    return True


def check_same_origin(request: Request) -> None:
    """Stop other web sites open in a browser from sending commands."""
    origin = request.headers.get("origin")
    if origin and urlsplit(origin).netloc != request.headers.get("host"):
        raise HTTPException(403, "This request came from another web site.")


def require_operator(request: Request) -> None:
    if not is_this_computer(request):
        raise HTTPException(
            403,
            "Only the laptop running Nnwom can do this. "
            "On that laptop, open the Nnwom app.",
        )
    check_same_origin(request)


class PinGuard:
    """Checks the remote PIN and slows down guessing."""

    MAX_TRIES = 5
    LOCK_SECONDS = 60

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._failures: dict[str, int] = {}
        self._locked_until: dict[str, float] = {}

    def check(self, client: str, given: str, expected: str) -> None:
        wait = self._locked_until.get(client, 0) - self._clock()
        if wait > 0:
            raise HTTPException(
                429, f"Too many wrong PINs. Wait {int(wait) + 1} seconds."
            )
        if hmac.compare_digest(given.encode(), expected.encode()):
            self._failures.pop(client, None)
            return
        failures = self._failures.get(client, 0) + 1
        if failures >= self.MAX_TRIES:
            self._locked_until[client] = self._clock() + self.LOCK_SECONDS
            failures = 0
        self._failures[client] = failures
        raise HTTPException(401, "Wrong PIN.")
