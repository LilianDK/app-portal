# Portal mit Anmeldung auf Port 8080, auf einem Docker Hardened Image wie bloodhound-F14.
# Die Basis von dhi.io ist kostenlos, braucht aber einmal eine Anmeldung: docker login dhi.io
# Laufzeit-Image ohne Shell und Paketmanager, läuft als Nutzer nonroot (65532). Der Server nutzt
# nur die Standardbibliothek, daher gibt es keine Build-Stufe.
FROM dhi.io/python:3.12-debian13

LABEL org.opencontainers.image.title="app-portal" \
      org.opencontainers.image.description="Zentrales Frontend/Launcher für interne Anwendungen"

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    PORTAL_HOST=0.0.0.0 PORTAL_PORT=8080 PORTAL_AUTH_DIR=/etc/portal-auth

WORKDIR /srv
COPY server/ server/
COPY web/ web/

# Als Zahl, damit Kubernetes runAsNonRoot prüfen kann
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["python3", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)"]
ENTRYPOINT ["python3", "server/server.py"]
CMD []
