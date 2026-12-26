# Everything here comes from the lockfile.
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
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
FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199
WORKDIR /app
COPY apps/renderer/package.json ./
COPY --from=modules /modules ./node_modules
COPY apps/renderer/server.mjs apps/renderer/scrape.mjs apps/renderer/sign-in.mjs apps/renderer/private-ip.mjs apps/renderer/guard-proxy.mjs apps/renderer/snapshot.mjs apps/renderer/live.mjs apps/renderer/recapture.mjs ./
COPY --from=capture /out/capture-page.js /out/capture-patches.js ./
USER pwuser
ENV PORT=3300
EXPOSE 3300
CMD ["node", "server.mjs"]
