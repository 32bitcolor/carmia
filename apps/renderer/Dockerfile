# Everything here comes from the lockfile.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
RUN npm i -g pnpm@11.10.0 >/dev/null
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./

# Server recapture: the Carmia Capture extension's serializer and page patches, built for injection (recapture.mjs).
FROM base AS capture
COPY packages ./packages
COPY apps/capture-extension ./apps/capture-extension
RUN pnpm install --frozen-lockfile --filter "@carmia/capture-extension..." && mkdir /out && node apps/capture-extension/build.mjs --server /out

# What the renderer runs with: playwright-core.
FROM base AS modules
COPY apps/renderer/package.json ./apps/renderer/
RUN pnpm install --frozen-lockfile --prod --filter @carmia/renderer && cp -rL apps/renderer/node_modules /modules

# Headless Chromium + Node from the official Playwright image (browser versions match playwright-core).
FROM mcr.microsoft.com/playwright:v1.64.1-noble@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f
WORKDIR /app
COPY apps/renderer/package.json ./
COPY --from=modules /modules ./node_modules
COPY apps/renderer/server.mjs apps/renderer/scrape.mjs apps/renderer/sign-in.mjs apps/renderer/private-ip.mjs apps/renderer/guard-proxy.mjs apps/renderer/snapshot.mjs apps/renderer/live.mjs apps/renderer/recapture.mjs ./
COPY --from=capture /out/capture-page.js /out/capture-patches.js ./
USER pwuser
ENV PORT=3300
EXPOSE 3300
CMD ["node", "server.mjs"]
