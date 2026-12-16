# The KAzuGuru server: API, the built app, nightly backups. Build from the project folder:
#   docker compose build

FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY app/package.json app/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY shared shared
COPY app app
RUN npm run build --workspace app

FROM node:24-trixie-slim
# pg_dump and pg_restore of the same major version as the database, restic for backups,
# and Poppler to read PDF pages (SPEC, Architecture).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl restic poppler-utils \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt trixie-pgdg main" \
      > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client-19 \
 && apt-get purge -y curl && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY app/package.json app/
RUN npm ci --omit=dev --workspace server --no-audit --no-fund && npm cache clean --force
COPY tsconfig.base.json ./
COPY shared/src shared/src
COPY server/src server/src
COPY --from=build /app/app/dist app/dist

ENV HOST=0.0.0.0 PORT=3000 APP_DIST=/app/app/dist FILES_DIR=/data/files
RUN mkdir -p /data/files /backups && chown node:node /data/files /backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/src/main.ts"]
