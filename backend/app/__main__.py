"""Start Nnwom from the source folder:  python -m app

The installed app starts through `app.desktop` instead, without this window.
"""

import argparse
import sys
import threading
import time
import webbrowser
from pathlib import Path

from app.core.network import local_addresses
from app.main import create_app
from app.server import is_listening, make_server, open_sockets, running_copy_is_old


def _open_when_ready(port: int) -> None:
    for _ in range(100):
        if is_listening(port):
            webbrowser.open(f"http://localhost:{port}/operator")
            return
        time.sleep(0.2)


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app", description="Start Nnwom")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument(
        "--host",
        default="0.0.0.0",
        help="use 127.0.0.1 to block phones and other devices",
    )
    parser.add_argument("--data-dir", type=Path, help="where songs are saved")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")  # old consoles lack ɛ and ɔ

    if is_listening(args.port):
        if running_copy_is_old(args.port):
            print("An OLDER copy of Nnwom is still running.")
            print("Close its black window, then double-click start.bat again.")
            sys.exit(1)
        print(f"Port {args.port} is already in use. Nnwom may already be running.")
        print(f"Open http://localhost:{args.port}/operator")
        print("If another program is using the port, start with: --port 8010")
        if not args.no_browser:
            webbrowser.open(f"http://localhost:{args.port}/operator")
        sys.exit(1)

    try:
        sockets = open_sockets(args.host, args.port)
    except OSError as error:
        print(f"Cannot use port {args.port}: {error}")
        print("Try another one, for example: --port 8010")
        sys.exit(1)

    app = create_app(args.data_dir)
    for message in app.state.services.messages:
        print(message)
    base = f"http://localhost:{args.port}"
    print()
    print("Nnwom is running. Keep this window open during the service.")
    print(f"  Operator screen:  {base}/operator")
    print(f"  Projector screen: {base}/display")
    if args.host == "0.0.0.0":
        for ip in local_addresses():
            print(f"  Phone remote:     http://{ip}:{args.port}/remote")
    print(f"  Remote PIN:       {app.state.services.settings.get('remote_pin')}")
    print("Press Ctrl+C to stop.")
    print()

    if not args.no_browser:
        threading.Thread(
            target=_open_when_ready, args=(args.port,), daemon=True
        ).start()
    try:
        make_server(app, args.host, args.port).run(sockets=sockets)
    except KeyboardInterrupt:
        pass
    print("Nnwom has stopped.")


if __name__ == "__main__":
    main()
