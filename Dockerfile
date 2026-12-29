# CIRCUS container images
#
#   target `web` -> circus-web: Caddy + web UI (SPA)
#   target `api` -> circus-api: API server, CIRCUS RS, CS job manager
#   target `job-runner` -> circus-job-runner: standalone CAD execution service

ARG NODE_VERSION=26

# ---------------------------------------------------------------------------
# build (shared; not published)
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm AS build

WORKDIR /var/circus
COPY . .
# Install the pnpm version pinned by `packageManager` in package.json
# (corepack is no longer bundled with Node 25+)
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
# Only the web UI needs a build; the server runs the TypeScript sources directly
RUN pnpm install --frozen-lockfile && \
    pnpm -F @utrad-ical/circus-web-ui run build

# ---------------------------------------------------------------------------
# web -> circus-web
# Serves the SPA and proxies /api and /rs to the api service
# ---------------------------------------------------------------------------
FROM caddy:2 AS web

COPY --from=build /var/circus/packages/circus-web-ui/dist /srv
COPY LICENSE packages/circus-web-ui/NOTICE.md /srv/
COPY packages/circus-rs/NOTICE.md /srv/NOTICE-RS.md
COPY docker/caddy/Caddyfile /etc/caddy/Caddyfile

EXPOSE 80

# ---------------------------------------------------------------------------
# api -> circus-api
# API server (including the job manager) and CIRCUS RS
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS api

# Docker CLI is used to run dicom_utility
# (Docker-outside-of-Docker via the mounted /var/run/docker.sock)
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker

# The server runs the TypeScript sources directly (Node.js type stripping).
# devDependencies are still included; pruning them is left for later.
COPY --from=build /var/circus /var/circus
RUN rm -rf /var/circus/packages/circus-web-ui/dist

COPY docker/api/entrypoint.sh /usr/local/bin/circus-entrypoint
# Administration commands (e.g., `docker compose run --rm api circus db migrate`)
COPY docker/api/circus /usr/local/bin/circus

ENV TZ=UTC \
    IP=0.0.0.0

WORKDIR /var/circus/packages/circus-api

EXPOSE 8080

ENTRYPOINT ["circus-entrypoint"]
CMD ["node", "server.ts"]

# ---------------------------------------------------------------------------
# job-runner -> circus-job-runner
# Keep the workspace links so Node can run the TypeScript sources outside
# node_modules.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runner-deps

WORKDIR /var/circus
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/circus-api-schema/package.json packages/circus-api-schema/
COPY packages/circus-job-runner/package.json packages/circus-job-runner/
COPY packages/circus-lib/package.json packages/circus-lib/
RUN npm install -g "$(node -p 'require("./package.json").packageManager')" && \
    pnpm --filter @utrad-ical/circus-job-runner... install --prod --frozen-lockfile

FROM node:${NODE_VERSION}-bookworm-slim AS job-runner

WORKDIR /var/circus
COPY --from=runner-deps /var/circus/ ./
COPY LICENSE ./
COPY packages/circus-api-schema/src packages/circus-api-schema/src
COPY packages/circus-job-runner/src packages/circus-job-runner/src
COPY packages/circus-lib/src packages/circus-lib/src
COPY packages/circus-job-runner/runner.example.yaml runner.yaml

EXPOSE 8080
ENTRYPOINT ["node", "packages/circus-job-runner/src/main.ts"]
CMD ["/var/circus/runner.yaml"]
