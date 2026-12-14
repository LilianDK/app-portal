# app-portal

Zentrales Einstiegs-Frontend für interne Anwendungen (bloodhound, quackflow, hornet, shellSniffer, …).
Statische Seite, ausgeliefert von nginx, gebaut als Docker-Image, deployt per Argo CD mit Helm.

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
                         HTTPRoute/ListenerSet (Plattform) ─▶ Service ─▶ Deployment (nginx) + ConfigMap apps.json
```

* **Registry:** GitHub Container Registry, Login in CI über das eingebaute `GITHUB_TOKEN`.
* **Image** enthält nur HTML/CSS/JS + nginx. Die App-Liste kommt aus den Helm-Values →
  ConfigMap. Neue App = ein Commit, kein Rebuild.
* **GitOps:** Alles, was im Cluster läuft, steht in `values-prod.yaml`. Rollback = Git-Revert.

## Neue Anwendung hinzufügen

In [`charts/app-portal/values-prod.yaml`](charts/app-portal/values-prod.yaml) unter `apps:`
ergänzen, committen, pushen:

```yaml
  - name: Firefly
    description: Was die App macht
    url: https://firefly.example.com
    category: Tools
    color: "#f5a524"
    icon: https://…/logo.svg     # optional, sonst Initialen
    tags: [finance]              # optional, für die Suche
```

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

## Lokal

```powershell
docker build -t app-portal .
docker run --rm -p 8080:8080 app-portal
```

→ http://localhost:8080 (nutzt `web/config/apps.json` als Dev-Konfiguration).

Chart prüfen:

```powershell
helm template app-portal charts/app-portal -f charts/app-portal/values-prod.yaml
```
