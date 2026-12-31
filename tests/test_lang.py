"""Jeder feste Text der Seiten und jeder Text der App-Liste hat eine englische Fassung. Start: python tests/test_lang.py"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAME = {"LDK-Portal-Experimentell", "Anmelden · LDK-Portal-Experimentell", "EN"}   # in beiden Sprachen gleich oder nur im Browser-Tab


def test_every_text_has_an_english_one():
    known = {json.loads(a) for a in re.findall(r'^\s*("(?:[^"\\]|\\.)*"): "', (ROOT / "web/lang-en.js").read_text(encoding="utf-8"), re.M)}
    texts = set()
    for page in ("index.html", "login.html"):
        source = re.sub(r"(?s)<!--.*?-->|<script.*?</script>", "", (ROOT / "web" / page).read_text(encoding="utf-8"))
        texts |= {t.strip() for t in re.findall(r'(?:aria-label|title|placeholder)="([^"]+)"', source) + re.findall(r">([^<]+)<", source)}
    values = (ROOT / "charts/app-portal/values-prod.yaml").read_text(encoding="utf-8")
    texts |= {t.strip(" \"'") for t in re.findall(r"^\s*(?:description|category|heading|subtitle|status):\s*(.+)$", values, re.M)}
    missing = {t for t in texts if re.search(r"[A-Za-zÄÖÜäöü]{2}", t)} - known - SAME
    assert not missing, f"In web/lang-en.js fehlen: {missing}"


if __name__ == "__main__":
    test_every_text_has_an_english_one()
    print("ok")
