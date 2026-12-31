"""Liefert das Portal aus, aber nur an angemeldete Nutzer.

Umgebungsvariablen:
  PORTAL_AUTH_DIR  Verzeichnis mit users.json und optional session-key (Standard: .auth im Repo)
  PORTAL_HOST      Standard 127.0.0.1, im Container 0.0.0.0
  PORTAL_PORT      Standard 8097, im Container 8080
"""

import json
import mimetypes
import os
import signal
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from auth import SESSION_SECONDS, Auth

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
COOKIE = "portal_session"
# Ohne Anmeldung erreichbar: nur, was die Anmeldemaske selbst braucht
PUBLIC = {"/styles.css", "/lang.js", "/lang-en.js", "/img/stars-a.svg", "/img/stars-b.svg", "/img/moon.svg", "/img/dial.svg", "/img/hex.svg", "/img/favicon.svg"}
MAX_FAILURES, FAILURE_WINDOW = 10, 300

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("image/svg+xml", ".svg")

auth = Auth(Path(os.environ.get("PORTAL_AUTH_DIR", ROOT / ".auth")))
failures: dict[str, list[float]] = {}
failures_lock = threading.Lock()


def blocked(name: str) -> bool:
    with failures_lock:
        recent = [t for t in failures.get(name, []) if t > time.time() - FAILURE_WINDOW]
        failures[name] = recent
        return len(recent) >= MAX_FAILURES


class Handler(BaseHTTPRequestHandler):
    server_version = "portal"
    sys_version = ""
    timeout = 15

    def reply(self, status, body=b"", content_type="text/plain; charset=utf-8", headers=()):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; img-src 'self' data: https:; form-action 'self'; "
                         "base-uri 'none'; frame-ancestors 'none'")
        for key, value in headers:
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def redirect(self, target, headers=()):
        self.reply(303, headers=[("Location", target), *headers])

    def login_page(self, status=200, error=""):
        page = (WEB / "login.html").read_text(encoding="utf-8")
        note = f'<p class="login-error" role="alert">{error}</p>' if error else ""
        self.reply(status, page.replace("<!--error-->", note).encode(), "text/html; charset=utf-8")

    def user(self):
        # Selbst zerlegen statt SimpleCookie: Das bricht bei einem fremden Cookie mit Leerzeichen oder
        # JSON-Wert (andere Apps auf derselben Domain) still ab und verliert dann auch die Sitzung.
        for part in self.headers.get("Cookie", "").split(";"):
            name, _, value = part.strip().partition("=")
            if name == COOKIE and value:
                return auth.read_session(value.strip('"'))
        return None

    def cookie(self, value, max_age):
        secure = "; Secure" if self.headers.get("X-Forwarded-Proto") == "https" else ""
        return ("Set-Cookie", f"{COOKIE}={value}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}")

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path == "/healthz":
            return self.reply(200, b"ok\n")
        user = self.user()
        if path == "/login":
            return self.redirect("/") if user else self.login_page()
        if not user and path not in PUBLIC:
            return self.redirect("/login") if path in ("/", "/index.html") else self.reply(401, b"Nicht angemeldet\n")
        if path == "/api/me":
            return self.reply(200, json.dumps(user).encode(), "application/json")
        self.send_file("/index.html" if path == "/" else path)

    do_HEAD = do_GET

    def send_file(self, path):
        try:
            file = (WEB / path.lstrip("/")).resolve()
            if not file.is_relative_to(WEB) or not file.is_file():
                return self.reply(404, b"Nicht gefunden\n")
        except (ValueError, OSError):
            return self.reply(404, b"Nicht gefunden\n")
        kind = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if kind.startswith("text/") or kind == "application/json":
            kind += "; charset=utf-8"
        self.reply(200, file.read_bytes(), kind)

    def do_POST(self):
        path = urlsplit(self.path).path
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403, b"Verboten\n")
        if path == "/logout":
            return self.redirect("/login", [self.cookie("", 0)])
        if path != "/login":
            return self.reply(404, b"Nicht gefunden\n")
        try:
            length = int(self.headers.get("Content-Length", ""))
            if not 0 <= length <= 4096:
                raise ValueError
            form = parse_qs(self.rfile.read(length).decode(), keep_blank_values=True)
        except ValueError:
            return self.reply(400, "Ungültige Anfrage\n".encode())
        name, password = (form.get(key, [""])[0] for key in ("username", "password"))
        name = name.strip().lower()
        known = name in auth.users()
        if known and blocked(name):
            return self.login_page(429, "Zu viele Fehlversuche. Bitte in ein paar Minuten erneut versuchen.")
        if not auth.login(name, password):
            if known:
                with failures_lock:
                    failures.setdefault(name, []).append(time.time())
            return self.login_page(401, "Benutzername oder Passwort ist falsch.")
        with failures_lock:
            failures.pop(name, None)
        self.redirect("/", [self.cookie(auth.create_session(name), SESSION_SECONDS)])

    def log_message(self, fmt, *args):
        if self.path != "/healthz":
            super().log_message(fmt, *args)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 256  # Standard ist 5, dann gehen schon beim Laden einer Seite Verbindungen verloren


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    address = os.environ.get("PORTAL_HOST", "127.0.0.1"), int(os.environ.get("PORTAL_PORT", "8097"))
    print(f"Portal läuft auf http://{address[0]}:{address[1]}", flush=True)
    Server(address, Handler).serve_forever()
