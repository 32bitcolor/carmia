# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
RUN npm i -g pnpm@11 >/dev/null
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/studio ./apps/studio
COPY apps/player/public/golden ./apps/player/public/golden
COPY examples ./examples
RUN pnpm install --frozen-lockfile --filter "@courseforge/studio..."
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @courseforge/studio build

# One-shot migration job (has the Prisma CLI).
FROM build AS migrate
WORKDIR /repo/apps/studio
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:24-alpine AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/studio/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/studio/.next/static ./apps/studio/.next/static
COPY --from=build --chown=node:node /repo/apps/studio/public ./apps/studio/public
# Uploaded images live on a volume mounted here.
RUN mkdir -p /data/assets && chown node:node /data/assets
ENV ASSET_DIR=/data/assets
USER node
ARG GIT_SHA=dev
ENV GIT_SHA=${GIT_SHA}
EXPOSE 3000
CMD ["node", "apps/studio/server.js"]
