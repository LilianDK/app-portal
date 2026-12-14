# app-portal

Zentrales Einstiegs-Frontend für interne Anwendungen (bloodhound, quackflow, hornet, shellSniffer, …).
Statische Seite, ausgeliefert von nginx, gebaut als Docker-Image, deployt per Argo CD mit Helm.

## Architektur

```
 push ──▶ GitHub (LilianDK/app-portal)
            │
            ├─ build.yml: Image bauen ──▶ ghcr.io/liliandk/app-portal:sha-xxxxxxx  (öffentlich)
            │              └─ schreibt neuen Tag in argocd/apps/app-portal.yaml (Commit)
            │
            ├─ chart.yml: helm lint/template mit den Values aus der Argo-Application
            │
            └─ argocd/bootstrap.yaml  (App-of-Apps, einmalig angewendet)
                  └─ argocd/apps/app-portal.yaml  (Helm-Values inkl. App-Liste)
                        └─ charts/app-portal ──▶ Namespace app-portal:
                              Ingress ─▶ Service ─▶ Deployment (nginx) + ConfigMap apps.json
```

* **Registry:** GitHub Container Registry, Login in CI über das eingebaute `GITHUB_TOKEN`.
* **Image** enthält nur HTML/CSS/JS + nginx. Die App-Liste kommt aus den Helm-Values →
  ConfigMap. Neue App = ein Commit, kein Rebuild.
* **GitOps:** Alles, was im Cluster läuft, steht in `argocd/apps/`. Rollback = Git-Revert.

## Neue Anwendung hinzufügen

In [`argocd/apps/app-portal.yaml`](argocd/apps/app-portal.yaml) unter
`spec.source.helm.valuesObject.apps` ergänzen, committen, pushen:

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

## Einmalige Einrichtung (auf dem System mit Argo CD)

1. **Repo-Zugriff** (Repo ist privat), z. B. per Deploy Key oder Fine-grained-Token
   mit Leserecht als Argo-CD-Repository-Secret. Bei Deploy Key `repoURL` in
   `argocd/bootstrap.yaml` und `argocd/apps/app-portal.yaml` auf
   `git@github.com:LilianDK/app-portal.git` ändern.
2. **Hostname** in `argocd/apps/app-portal.yaml` (`ingress.host`) setzen, DNS darauf zeigen lassen.
   Für HTTPS `ingress.tls.enabled: true` und ggf. eine cert-manager-Annotation.
3. **Bootstrap anwenden:**
   ```powershell
   kubectl apply -n argocd -f argocd/bootstrap.yaml
   ```

Das Image ist öffentlich, ein Pull-Secret ist nicht nötig.

## Lokal

```powershell
docker build -t app-portal .
docker run --rm -p 8080:8080 app-portal
```

→ http://localhost:8080 (nutzt `web/config/apps.json` als Dev-Konfiguration).

Chart prüfen:

```powershell
helm template app-portal charts/app-portal
```
