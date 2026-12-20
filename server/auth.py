"""Passwort-Hashes und signierte Sitzungen. Nur Standardbibliothek."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from pathlib import Path

SESSION_SECONDS = 12 * 3600
_SCRYPT = {"n": 2**14, "r": 8, "p": 1}
_scrypt_lock = threading.Lock()  # scrypt braucht 16 MB pro Aufruf, daher nacheinander


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    with _scrypt_lock:
        digest = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    return f"{salt.hex()}${digest.hex()}"


def check_password(password: str, stored: str) -> bool:
    salt = bytes.fromhex(stored.split("$")[0])
    return hmac.compare_digest(hash_password(password, salt), stored)


class Auth:
    """Liest users.json bei jeder Prüfung neu, Änderungen gelten also ohne Neustart."""

    def __init__(self, directory: Path):
        self.users_file = directory / "users.json"
        key_file = directory / "session-key"
        # Ohne Datei gilt ein zufälliger Schlüssel bis zum Neustart (nur bei genau einer Instanz sinnvoll)
        self.key = (key_file.read_text().strip() if key_file.exists() else secrets.token_hex(32)).encode()
        if len(self.key) < 32:
            raise SystemExit("session-key ist zu kurz (mindestens 32 Zeichen)")
        self.users()  # bei fehlender oder kaputter Datei gleich beim Start abbrechen
        self._dummy = hash_password("unbekannt")

    def users(self) -> dict:
        return json.loads(self.users_file.read_text(encoding="utf-8"))

    def login(self, name: str, password: str) -> bool:
        user = self.users().get(name)
        # Auch bei unbekanntem Namen rechnen, damit die Dauer nichts verrät
        ok = check_password(password, user["hash"] if user else self._dummy)
        return ok and user is not None

    def _sign(self, payload: str, user: dict) -> str:
        # Der Hash geht in die Signatur ein: neues Passwort = alte Sitzungen ungültig
        message = f"{payload}|{user['hash']}".encode()
        return hmac.new(self.key, message, hashlib.sha256).hexdigest()

    def create_session(self, name: str) -> str:
        data = json.dumps([name, int(time.time()) + SESSION_SECONDS]).encode()
        payload = base64.urlsafe_b64encode(data).decode().rstrip("=")
        return f"{payload}.{self._sign(payload, self.users()[name])}"

    def read_session(self, token: str) -> dict | None:
        try:
            payload, signature = token.split(".")
            name, expires = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
            user = self.users().get(name)
            if not user or not hmac.compare_digest(signature.encode(), self._sign(payload, user).encode()):
                return None
            return {"name": name, "role": user["role"]} if expires > time.time() else None
        except (ValueError, TypeError):
            return None
