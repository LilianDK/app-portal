# Portal mit Anmeldung, läuft unprivilegiert auf Port 8080.
FROM python:3.12-slim

LABEL org.opencontainers.image.title="app-portal" \
      org.opencontainers.image.description="Zentrales Frontend/Launcher für interne Anwendungen"

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    PORTAL_HOST=0.0.0.0 PORTAL_PORT=8080 PORTAL_AUTH_DIR=/etc/portal-auth

WORKDIR /srv
COPY server/ server/
COPY web/ web/

USER 10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2)"]
CMD ["python", "server/server.py"]
