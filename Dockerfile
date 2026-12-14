# Statisches Frontend, ausgeliefert von unprivilegiertem nginx (läuft als UID 101, Port 8080).
FROM nginxinc/nginx-unprivileged:1.27-alpine

LABEL org.opencontainers.image.title="app-portal" \
      org.opencontainers.image.description="Zentrales Frontend/Launcher für interne Anwendungen"

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY web/ /usr/share/nginx/html/

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
