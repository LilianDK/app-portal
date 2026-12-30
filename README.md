# app-portal

Zentrales Einstiegs-Frontend für interne Anwendungen (bloodhound, quackflow, hornet, shellSniffer, …).
Statische Seite mit Anmeldung, ausgeliefert von einem kleinen Python-Server, gebaut als Docker-Image, deployt per Argo CD mit Helm.

## Architektur

```
 push ──▶ GitHub (LilianDK/app-portal)
            │
            ├─ build.yml: Image bauen ──▶ ghcr.io/liliandk/app-portal:sha-xxxxxxx  (öffentlich)
            │              └─ schreibt neuen Tag in charts/app-portal/values-prod.yaml (Commit)
            │
            ├─ chart.yml: helm lint/template mit values-prod.yaml
            │
            └─ charts/app-portal  +  values-prod.yaml (inkl. App-Liste)
                  ▲
                  └── Argo CD (managed) synct ──▶ Namespace app-portal:
                         HTTPRoute/ListenerSet (Plattform) ─▶ Service ─▶ Deployment (Python) + ConfigMap apps.json
```

* **Registry:** GitHub Container Registry, Login in CI über das eingebaute `GITHUB_TOKEN`.
* **Image** enthält nur HTML/CSS/JS + den Server (`server/`, nur Standardbibliothek). Die App-Liste kommt aus den Helm-Values →
  ConfigMap. Neue App = ein Commit, kein Rebuild.
* **GitOps:** Alles, was im Cluster läuft, steht in `values-prod.yaml`. Rollback = Git-Revert.

## Neue Anwendung hinzufügen

In [`charts/app-portal/values-prod.yaml`](charts/app-portal/values-prod.yaml) unter `apps:`
ergänzen, committen, pushen:

```yaml
  - name: Firefly
    description: Was die App macht
    url: https://firefly.example.com
    area: ARC                    # ARC oder F14, sonst erscheint die App nicht
    branch: Dev Assistance       # nur F14: Ast im Skill Tree (Office Assistance oder Dev Assistance)
    level: 1                     # nur F14: 1 Wahrnehmung, 2 Verständnis, 3 Projektion
    category: Tools
    color: "#f5a524"
    icon: img/apps/firefly.svg   # optional, sonst Initialen: Datei aus web/img/apps/ (auch animiertes SVG) oder https-URL
    tags: [finance]              # optional, für die Suche
```

Fehlt in F14 `branch` oder `level`, steht die App unter dem Baum bei „Noch nicht eingeordnet“.
Äste und Ebenen selbst stehen unter `portal.areas`.

In ARC liegt die App auf der Prozesslinie (Phasen von links nach rechts) und zeigt als Planet auf ihren Schritt:

```yaml
    phase: Inception & Qualification   # nur ARC: Phase, in der der Schritt liegt
    step: "02"                         # nur ARC: id oder Name des Schritts
    uses: ["03"]                       # nur ARC, statt phase/step: App für mehrere Schritte, steht weiter außen
    free: true                         # nur ARC, statt step/uses: Planet schwebt ohne Linie am rechten Rand seiner Phase ("phase", sonst die erste)
    effect: radar                      # nur ARC, optional: Signalringe und Radarzeiger statt Mond
```

Phasen, Schritte, Decision Gates und noch geplante Apps (`planned`) stehen unter `portal.areas` → `flow`.
Ist eine geplante App freigeschaltet, reicht der Eintrag unter `apps:`, ihr blasser Platzhalter verschwindet dann von selbst.

Pflicht sind `name` und `url` (fehlt eins, schlägt `helm template` mit klarer Meldung fehl).
Argo CD rendert den Chart neu, die Checksumme der Konfiguration ändert sich, die Pods rollen neu.

## Einrichtung in Argo CD (UI)

1. *Settings → Repositories*: Repo verbinden (privat → Deploy Key oder Fine-grained-Token, nur lesen).
2. *+ New App*:

   | Feld | Wert |
   |---|---|
   | Application Name | `app-portal` |
   | Project | `default` (bzw. dein Projekt) |
   | Sync Policy | Automatic, Prune Resources, Self Heal |
   | Sync Options | Auto-Create Namespace |
   | Repository URL | `https://github.com/LilianDK/app-portal.git` |
   | Revision | `main` |
   | Path | `charts/app-portal` |
   | Cluster URL | `https://kubernetes.default.svc` |
   | Namespace | `app-portal` |
   | Helm → Values Files | `values-prod.yaml` |

[`argocd/application.yaml`](argocd/application.yaml) ist dasselbe als YAML (Referenz bzw. für
selbst betriebenes Argo CD).

Das Image ist öffentlich, ein Pull-Secret ist nicht nötig.

Es baut wie bloodhound-F14 auf einem [Docker Hardened Image](https://docs.docker.com/dhi/) auf
(`dhi.io/python:3.12-debian13`): keine Shell, kein Paketmanager, Nutzer `nonroot` (65532). Für
die Basis braucht der Build eine Anmeldung bei dhi.io, in GitHub über das Repository-Secret
`DOCKERHUB_TOKEN` (Docker-Hub-Zugriffstoken von schiggyldk). Vor dem Push startet der Build das
Image einmal und prüft `/healthz`, die Anmeldeseite und den Schutz der übrigen Dateien.

## Anmeldung

Der Server liefert Seite und App-Liste nur an angemeldete Nutzer aus. Passwörter sind als
scrypt-Hash gespeichert, Sitzungen gelten 12 Stunden. Die Rolle `admin` hat bisher keine
zusätzlichen Rechte.

Alles Geheime liegt in `.auth/` und **darf nicht committet werden** (steht in `.gitignore`):
`users.json` (Hashes), `session-key` und `zugangsdaten.json` (Passwörter im Klartext, nur lokal).

```powershell
python server/users.py add mila            # anlegen oder Passwort neu setzen
python server/users.py add chefin --admin
python server/users.py remove mila
```

Jeder dieser Aufrufe schreibt außerdem `.auth/argo-users.txt`: Namen, Rollen und Hashes als eine
Zeile für Argo CD. `python server/users.py list` erzeugt die Datei, ohne etwas zu ändern.

### Nutzer in den Cluster bringen, nur mit Argo CD

Der Chart legt das Secret selbst an, sobald der Parameter `auth.users` gesetzt ist:

1. `.auth/argo-users.txt` öffnen und den ganzen Inhalt kopieren (eine lange Zeile, beginnt mit `eyJ`).
2. In Argo CD die Anwendung `app-portal` öffnen und oben links auf *Details* (je nach Version *App Details*) klicken.
3. Reiter *Parameters* öffnen, *Edit* klicken.
4. Bei `auth.users` den kopierten Text einfügen und mit *Save* speichern.
5. Argo CD synct von selbst, sonst *Sync* klicken. Danach sind Secret `app-portal-users` und ein neuer Pod da.

Neue Nutzer oder Passwörter: `users.py` aufrufen und die Schritte mit dem neuen Inhalt wiederholen.

Gut zu wissen:

* Wer die Anwendung in Argo CD lesen darf, kann den Parameter und damit Namen und Hashes sehen. Die Passwörter
  selbst stehen nicht darin.
* Das Portal läuft auf diesem Weg mit einer Instanz. Den Sitzungsschlüssel erzeugt sie beim Start, nach
  einem Neustart müssen sich alle neu anmelden.
* Der Parameter gehört nur in Argo CD, **nie in eine Datei in Git**.

### Alternative mit kubectl

Bleibt `auth.users` leer, erwartet der Chart ein vorhandenes Secret (`auth.existingSecret`):

```powershell
kubectl -n app-portal create secret generic app-portal-auth --from-file=users.json=.auth/users.json --from-file=session-key=.auth/session-key
```

## Lokal

```powershell
python server/server.py
```

Oder als Container:

```powershell
docker login dhi.io   # einmal, mit der Docker ID
docker build -t app-portal .
docker run --rm -p 8097:8080 -v "${PWD}/.auth:/etc/portal-auth:ro" app-portal
```

→ http://localhost:8097 (nutzt `web/config/apps.json` als Dev-Konfiguration).

Chart prüfen:

```powershell
helm template app-portal charts/app-portal -f charts/app-portal/values-prod.yaml
```

## Schwarzes Loch auf der Startseite

Unter dem Mond kann ein schwarzes Loch stehen, zum Beispiel als Eingang zum KI-Management-System:

```yaml
portal:
  blackhole:
    name: KI-Management-System
    status: in Vorbereitung     # optional, kleine Zeile darunter
    url: /ki/                   # optional, ohne url ist es nicht anklickbar
```

Ohne `name` erscheint es nicht. Gezeichnet wird es mit WebGL; ohne WebGL bleibt nur die Beschriftung.
Der Chart reicht alle Werte unter `portal` an das Frontend weiter, neue Felder brauchen keine Änderung an `_helpers.tpl`.
