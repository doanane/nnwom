"""Network sockets and the web server, shared by both ways of starting Nnwom."""

import json
import os
import socket
import urllib.error
import urllib.request

import uvicorn
from fastapi import FastAPI

from app.core.version import code_version


def is_listening(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(0.5)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def _listen(family: socket.AddressFamily, host: str, port: int) -> socket.socket:
    listener = socket.socket(family, socket.SOCK_STREAM)
    if os.name != "nt":
        # Allows a quick restart. On Windows this option would instead let two
        # copies share the port.
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        listener.bind((host, port))
    except OSError:
        listener.close()
        raise
    return listener


def open_sockets(host: str, port: int) -> list[socket.socket]:
    """Listen on `host`, and also on the IPv6 form of "localhost".

    Windows often tries ::1 first for "localhost"; without it every new
    connection can take two seconds.
    """
    sockets = [_listen(socket.AF_INET, host, port)]
    if host in ("0.0.0.0", "127.0.0.1"):
        try:
            sockets.append(_listen(socket.AF_INET6, "::1", port))
        except OSError:
            pass  # IPv6 is switched off on this computer
    return sockets


def running_copy_is_old(port: int) -> bool:
    """True if what answers on `port` is not running the code now installed."""
    url = f"http://127.0.0.1:{port}/api/version"
    try:
        with urllib.request.urlopen(url, timeout=3) as response:
            return json.load(response)["running"] != code_version()
    except urllib.error.HTTPError as error:
        return error.code == 404  # copies from before version checks
    except (OSError, ValueError, KeyError, TypeError):
        return False  # some other program


def make_server(app: FastAPI, host: str, port: int) -> uvicorn.Server:
    config = uvicorn.Config(
        app,
        host=host,
        port=port,
        log_level="warning",
        access_log=False,
        timeout_graceful_shutdown=2,
        proxy_headers=False,  # no proxy: never trust a claimed client address
    )
    return uvicorn.Server(config)
