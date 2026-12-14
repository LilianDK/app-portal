# app-portal

Zentrales Einstiegs-Frontend für interne Anwendungen (BloodHound, F14, Firefly, …).
Statische Seite, ausgeliefert von nginx, gebaut als Docker-Image, deployt per Argo CD.

## Architektur

```
 Entwickler ──push──▶ GitHub (app-portal)
                         │
                         ├─ GitHub Actions: build ──▶ ghcr.io/<owner>/app-portal:sha-xxxxxxx
                         │                    └─ schreibt neuen Tag in deploy/kustomization.yaml (Commit)
                         │
                         └─ deploy/ (Kustomize) ◀── Argo CD beobachtet main, synct automatisch
                                                        │
                                                        ▼
                                             Kubernetes: Namespace app-portal
                                             Ingress ─▶ Service ─▶ Deployment (nginx, 2 Pods)
                                                                    └─ ConfigMap apps.json
                                                                       (Liste der Anwendungen)
```

* **Registry:** GitHub Container Registry (`ghcr.io`). Liegt direkt neben dem Code,
  Login in CI über das eingebaute `GITHUB_TOKEN` – kein extra Account, keine Secrets.
* **Image** enthält nur HTML/CSS/JS + nginx. Die App-Liste steckt **nicht** im Image,
  sondern in `deploy/apps.json` → ConfigMap. Neue App eintragen = ein Commit, kein Rebuild.
* **GitOps:** Der CI-Job schreibt den neuen Image-Tag in `deploy/kustomization.yaml`;
  Argo CD zieht nach. Rollback = Git-Revert.

## Neue Anwendung hinzufügen

In `deploy/apps.json` einen Eintrag ergänzen:

```json
{ "name": "Firefly", "description": "…", "url": "https://firefly.example.com",
  "category": "Tools", "color": "#f5a524", "icon": "https://…/logo.svg", "tags": ["finance"] }
```

`icon` und `tags` sind optional; ohne Icon werden die Initialen angezeigt.

## Lokal starten

```powershell
docker build -t app-portal .
docker run --rm -p 8080:8080 app-portal
```

→ http://localhost:8080 (nutzt `web/config/apps.json` als Dev-Konfiguration).

## Einmalige Einrichtung

1. Repo pushen – der erste Workflow-Lauf erzeugt das Paket `ghcr.io/<owner>/app-portal`.
2. Paket-Sichtbarkeit: entweder unter *Packages → app-portal → Settings* auf **public**
   stellen, oder im Cluster ein Pull-Secret anlegen und in `deploy/deployment.yaml`
   `imagePullSecrets` einkommentieren:
   ```powershell
   kubectl -n app-portal create secret docker-registry ghcr-pull --docker-server=ghcr.io --docker-username=<owner> --docker-password=<PAT mit read:packages>
   ```
3. Hostname in `deploy/ingress.yaml` anpassen.
4. Argo-CD-Application anlegen (bei privatem Repo vorher das Repo in Argo CD registrieren):
   ```powershell
   kubectl apply -n argocd -f argocd/application.yaml
   ```
