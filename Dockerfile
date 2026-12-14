# syntax=docker/dockerfile:1
# Multi-stage build: compile the React client, install production server deps, then copy both into a small image
# that runs as the unprivileged "node" user.

FROM node:20-alpine AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
# Private staff sign-in address, baked into the client at build time. On Railway, set VITE_STAFF_PATH as a service variable.
ARG VITE_STAFF_PATH
ENV VITE_STAFF_PATH=$VITE_STAFF_PATH
# Which of the two shipping brands to build (a or b), and optional real names.
ARG VITE_BRAND
ARG VITE_BRAND_NAME
ARG VITE_BRAND_SHORT
ENV VITE_BRAND=$VITE_BRAND VITE_BRAND_NAME=$VITE_BRAND_NAME VITE_BRAND_SHORT=$VITE_BRAND_SHORT
RUN npm run build

FROM node:20-alpine AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# better-sqlite3 is optional (only for the one-off SQLite import script), so it is not built into the image.
RUN npm ci --omit=dev --omit=optional --no-audit --no-fund

FROM node:20-alpine
ENV NODE_ENV=production PORT=4000
RUN apk add --no-cache tini
WORKDIR /app
COPY --from=server-deps --chown=node:node /app/server/node_modules ./server/node_modules
COPY --chown=node:node server/package.json ./server/package.json
COPY --chown=node:node server/src ./server/src
COPY --from=client --chown=node:node /app/client/dist ./client/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1
# tini forwards SIGTERM so the server's graceful shutdown runs.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server/src/index.js"]
