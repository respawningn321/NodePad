#!/usr/bin/env python3
"""
One-step NodePad launch (Python 3 runtime).
Serves the repo root as static files and opens the default browser.

Usage:
  python scripts/launch.py
  NODEPAD_PORT=8080 NODEPAD_NO_BROWSER=1 python scripts/launch.py
"""

from __future__ import annotations

import http.server
import os
import socket
import socketserver
import sys
import webbrowser
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PREFERRED_PORT = int(os.environ.get("NODEPAD_PORT", "8080"))
NO_BROWSER = bool(os.environ.get("NODEPAD_NO_BROWSER"))
MAX_PORT_TRIES = 20


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A003
        # Keep launch console readable; only print errors via default if needed.
        pass

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def find_free_port(start: int) -> int:
    port = start
    for _ in range(MAX_PORT_TRIES):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", port))
            except OSError:
                port += 1
                continue
            return port
    raise OSError(f"could not bind a local port (tried from {start})")


def main() -> int:
    index = ROOT / "index.html"
    if not index.is_file():
        print(
            "NodePad launch failed: index.html not found in app root.\n"
            f"Expected: {index}",
            file=sys.stderr,
        )
        return 1

    try:
        port = find_free_port(PREFERRED_PORT)
    except OSError as err:
        print(
            "NodePad launch failed: could not bind a local port.\n"
            f"Tried from port {PREFERRED_PORT}. {err}",
            file=sys.stderr,
        )
        return 1

    handler = partial(QuietHandler, directory=str(ROOT))
    # Allow reusing the address quickly after Ctrl+C on some platforms.
    socketserver.TCPServer.allow_reuse_address = True

    try:
        httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
    except OSError as err:
        print(
            "NodePad launch failed: could not start the static server.\n"
            f"{err}",
            file=sys.stderr,
        )
        return 1

    url = f"http://127.0.0.1:{port}/"
    print()
    print(f"NodePad is running at {url}")
    print("Leave this terminal open while you use the app.")
    print("When you are done, press Ctrl+C here to stop the server.")
    print("(Closing the browser tab does not stop the server.)")
    print()

    if not NO_BROWSER:
        try:
            # webbrowser.open uses the platform default browser.
            webbrowser.open(url)
        except Exception as err:  # noqa: BLE001 — surface any open failure
            print(
                "Server is up, but the default browser could not be opened automatically.",
                file=sys.stderr,
            )
            print(f"Open this URL manually: {url}", file=sys.stderr)
            print(str(err), file=sys.stderr)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped. You can close this window.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
