# app-portal

Central entry point for internal applications (bloodhound, quackflow, hornet, shellSniffer, …).
A static page with a sign-in, served by a small Python server, built as a Docker image and deployed by Argo CD with Helm.

## Architecture

```
 push ──▶ GitHub (LilianDK/app-portal)
            │
            ├─ build.yml: build the image ──▶ ghcr.io/liliandk/app-portal:sha-xxxxxxx  (public)
            │              └─ writes the new tag into charts/app-portal/values-prod.yaml (commit)
            │
            ├─ chart.yml: helm lint/template with values-prod.yaml
            │
            └─ charts/app-portal  +  values-prod.yaml (incl. app list)
                  ▲
                  └── Argo CD (managed) syncs ──▶ namespace app-portal:
                         HTTPRoute/ListenerSet (platform) ─▶ service ─▶ deployment (Python) + ConfigMap apps.json
```

* **Registry:** GitHub Container Registry, sign-in in CI through the built-in `GITHUB_TOKEN`.
* **Image:** contains only HTML/CSS/JS and the server (`server/`, standard library only). The app list comes from the Helm values →
  ConfigMap. A new app is one commit, without a rebuild.
* **GitOps:** Everything that runs in the cluster is in `values-prod.yaml`. Rollback = Git revert.

## Languages

The portal is available in German and English. The button **EN** or **DE** in the header and on the sign-in page switches it without a
reload, and the browser remembers the choice. German is the language in the code and in the app list. The English texts are in
`web/lang-en.js`, and `web/lang.js` applies them. `python tests/test_lang.py` reports missing texts.

## Adding an application

Add it in [`charts/app-portal/values-prod.yaml`](charts/app-portal/values-prod.yaml) under `apps:`,
commit and push:

```yaml
  - name: Firefly
    description: Was die App macht   # in German, the English version goes into web/lang-en.js
    url: https://firefly.example.com
    area: ARC                    # ARC or F14, otherwise the app does not appear
    branch: Dev Assistance       # F14 only: branch in the skill tree (Office Assistance or Dev Assistance)
    level: 1                     # F14 only: 1 Wahrnehmung (perception), 2 Verständnis (comprehension), 3 Projektion (projection)
    category: Tools
    color: "#f5a524"
    icon: img/apps/firefly.svg   # optional, otherwise initials: file from web/img/apps/ (also animated SVG) or https URL
    tags: [finance]              # optional, for the search
```

A new description or category without an entry in `web/lang-en.js` is shown in German in both languages. The entry needs a new image.

If `branch` or `level` is missing in F14, the app is listed below the tree under “Not assigned yet”.
Branches and levels themselves are under `portal.areas`.

In ARC, the app is on the process line (phases from left to right) and points to its step as a planet:

```yaml
    phase: Inception & Qualification   # ARC only: phase that contains the step
    step: "02"                         # ARC only: id or name of the step
    uses: ["03"]                       # ARC only, instead of phase/step: app for several steps, placed further out
    free: true                         # ARC only, instead of step/uses: planet floats without a line at the right edge of its phase ("phase", otherwise the first)
    effect: radar                      # ARC only, optional: signal rings and a radar hand instead of a moon
```

Phases, steps, decision gates and apps still planned (`planned`) are under `portal.areas` → `flow`.
Once a planned app is available, the entry under `apps:` is enough, and its pale placeholder disappears by itself.

`name` and `url` are mandatory (if one is missing, `helm template` fails with a clear message).
Argo CD renders the chart again, the checksum of the configuration changes, and the pods are rolled out again.

## Setup in Argo CD (UI)

1. *Settings → Repositories*: connect the repository (private → deploy key or fine-grained token, read only).
2. *+ New App*:

   | Field | Value |
   |---|---|
   | Application Name | `app-portal` |
   | Project | `default` (or your project) |
   | Sync Policy | Automatic, Prune Resources, Self Heal |
   | Sync Options | Auto-Create Namespace |
   | Repository URL | `https://github.com/LilianDK/app-portal.git` |
   | Revision | `main` |
   | Path | `charts/app-portal` |
   | Cluster URL | `https://kubernetes.default.svc` |
   | Namespace | `app-portal` |
   | Helm → Values Files | `values-prod.yaml` |

[`argocd/application.yaml`](argocd/application.yaml) is the same as YAML (for reference or for a
self-hosted Argo CD).

The image is public, so no pull secret is needed.

Like bloodhound-F14, it builds on a [Docker Hardened Image](https://docs.docker.com/dhi/)
(`dhi.io/python:3.12-debian13`): no shell, no package manager, user `nonroot` (65532). For
the base image, the build needs a sign-in at dhi.io, on GitHub through the repository secret
`DOCKERHUB_TOKEN` (Docker Hub access token of schiggyldk). Before the push, the build starts the
image once and checks `/healthz`, the sign-in page and the protection of the other files.

## Sign-in

The server only delivers the page and the app list to signed-in users. Passwords are stored as
scrypt hashes, and sessions last 12 hours. The role `admin` has no
additional rights so far.

Everything secret is in `.auth/` and **must not be committed** (it is in `.gitignore`):
`users.json` (hashes), `session-key` and `zugangsdaten.json` (passwords in plain text, local only).

```powershell
python server/users.py add mila            # create or set a new password
python server/users.py add chefin --admin
python server/users.py remove mila
```

Each of these calls also writes `.auth/argo-users.txt`: names, roles and hashes as one
line for Argo CD. `python server/users.py list` creates the file without changing anything.

### Bringing users into the cluster, with Argo CD only

The chart creates the secret itself as soon as the parameter `auth.users` is set:

1. Open `.auth/argo-users.txt` and copy the whole content (one long line, starts with `eyJ`).
2. Open the application `app-portal` in Argo CD and click *Details* at the top left (*App Details*, depending on the version).
3. Open the tab *Parameters* and click *Edit*.
4. Paste the copied text at `auth.users` and save with *Save*.
5. Argo CD syncs by itself, otherwise click *Sync*. After that, the secret `app-portal-users` and a new pod exist.

New users or passwords: call `users.py` and repeat the steps with the new content.

Good to know:

* Anyone who may read the application in Argo CD can see the parameter and therefore names and hashes. The passwords
  themselves are not in it.
* In this setup, the portal runs with one instance. It creates the session key at startup, so everyone has to
  sign in again after a restart.
* The parameter belongs only in Argo CD, **never in a file in Git**.

### Alternative with kubectl

If `auth.users` stays empty, the chart expects an existing secret (`auth.existingSecret`):

```powershell
kubectl -n app-portal create secret generic app-portal-auth --from-file=users.json=.auth/users.json --from-file=session-key=.auth/session-key
```

## Locally

```powershell
python server/server.py
```

Or as a container:

```powershell
docker login dhi.io   # once, with your Docker ID
docker build -t app-portal .
docker run --rm -p 8097:8080 -v "${PWD}/.auth:/etc/portal-auth:ro" app-portal
```

→ http://localhost:8097 (uses `web/config/apps.json` as the development configuration).

Check the chart:

```powershell
helm template app-portal charts/app-portal -f charts/app-portal/values-prod.yaml
```

## Black hole on the start page

A black hole can be placed below the moon, for example as the entrance to the AI management system:

```yaml
portal:
  blackhole:
    name: KI-Management-System
    status: in Vorbereitung     # optional, small line below it
    url: /kims/                 # optional, without a url it cannot be clicked
```

It does not appear without `name`. It is drawn with WebGL; without WebGL only the label remains.
The chart passes all values under `portal` on to the frontend, so new fields need no change to `_helpers.tpl`.
