# syntax=docker/dockerfile:1
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
RUN npm i -g pnpm@11.10.0 >/dev/null
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/studio ./apps/studio
COPY apps/player ./apps/player
COPY apps/capture-extension ./apps/capture-extension
COPY examples ./examples
RUN pnpm install --frozen-lockfile --filter "@carmia/studio..." --filter "@carmia/player..." --filter "@carmia/capture-extension..."
ENV NEXT_TELEMETRY_DISABLED=1
# The export player (classic script, opens from file://) is packaged into web exports.
RUN pnpm --filter @carmia/player build:export
RUN pnpm --filter @carmia/capture-extension build
RUN pnpm --filter @carmia/studio build

# One-shot migration job: just the Prisma CLI and the migrations (a small image for self-hosters).
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS migrate
# Prisma's CLI otherwise asks its maker's server for updates on every start. Carmia sends nothing anywhere on its own.
ENV CHECKPOINT_DISABLE=1
WORKDIR /migrate
COPY deploy/docker/migrate/package.json deploy/docker/migrate/package-lock.json ./
RUN npm ci --no-audit --no-fund --loglevel=error
COPY apps/studio/prisma ./prisma
COPY apps/studio/prisma.config.ts ./
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Fonts for text sharp draws into images (the numbers on image-search contact sheets); without them it renders empty boxes.
RUN apk add --no-cache fontconfig font-dejavu
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/studio/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/studio/.next/static ./apps/studio/.next/static
COPY --from=build --chown=node:node /repo/apps/studio/public ./apps/studio/public
COPY --from=build --chown=node:node /repo/apps/player/dist-export ./player-export
ENV PLAYER_EXPORT_DIR=/app/player-export
# The help center's articles (Markdown, read at runtime).
COPY --chown=node:node docs/help ./help
ENV HELP_DIR=/app/help
# Uploaded images live on a volume mounted here.
# Source content (course reference files) lives apart from the public assets.
# Bulk-import files wait here (never served) until their import finishes.
RUN mkdir -p /data/assets /data/sources /data/imports && chown node:node /data/assets /data/sources /data/imports
ENV ASSET_DIR=/data/assets SOURCE_DIR=/data/sources IMPORT_DIR=/data/imports
USER node
ARG GIT_SHA=dev
ENV GIT_SHA=${GIT_SHA}
EXPOSE 3000
CMD ["node", "apps/studio/server.js"]
