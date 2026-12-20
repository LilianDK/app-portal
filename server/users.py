"""Nutzer verwalten. Schreibt nach .auth/ (steht in .gitignore, nie committen).

  python server/users.py add <name> [--admin]   Nutzer anlegen oder Passwort neu setzen
  python server/users.py remove <name>
  python server/users.py list

Neue Passwörter werden zufällig erzeugt und stehen in .auth/zugangsdaten.json.
"""

import json
import secrets
import sys
from pathlib import Path

from auth import hash_password

AUTH = Path(__file__).resolve().parent.parent / ".auth"
USERS, PASSWORDS, KEY = AUTH / "users.json", AUTH / "zugangsdaten.json", AUTH / "session-key"


def load(file):
    return json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}


def save(file, data):
    file.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main(args):
    admin = "--admin" in args
    args = [a for a in args if a != "--admin"]
    AUTH.mkdir(exist_ok=True)
    if not KEY.exists():
        KEY.write_text(secrets.token_hex(32))
    users, passwords = load(USERS), load(PASSWORDS)
    if args == ["list"]:
        for name, user in users.items():
            print(f"{name} ({user['role']})")
    elif len(args) == 2 and args[0] in ("add", "remove"):
        name = args[1].strip().lower()
        if args[0] == "add":
            passwords[name] = secrets.token_urlsafe(12)
            users[name] = {"role": "admin" if admin else "user", "hash": hash_password(passwords[name])}
        else:
            users.pop(name, None)
            passwords.pop(name, None)
        save(USERS, users)
        save(PASSWORDS, passwords)
        print(f"{name}: {'angelegt' if args[0] == 'add' else 'entfernt'}")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
