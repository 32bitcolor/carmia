# syntax=docker/dockerfile:1
FROM node:24-alpine
RUN npm i -g pnpm@11 >/dev/null
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/collab ./apps/collab
RUN pnpm install --frozen-lockfile --prod --filter "@courseforge/collab-server..." && chown -R node:node /repo
USER node
WORKDIR /repo/apps/collab
ENV NODE_ENV=production PORT=3200
EXPOSE 3200
# Node 24 runs TypeScript directly (type stripping); workspace packages resolve outside node_modules.
CMD ["node", "src/server.ts"]
