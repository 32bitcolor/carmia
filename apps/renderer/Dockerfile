# Server recapture: the Carmia Capture extension's serializer and page patches, built for injection (recapture.mjs).
FROM node:24-slim AS capture
WORKDIR /src
COPY apps/capture-extension/src apps/capture-extension/src
COPY packages/capture/src/assets.ts packages/capture/src/assets.ts
RUN npx --yes esbuild@0.28.2 apps/capture-extension/src/server-capture.ts --bundle --format=iife --target=chrome124 --minify --legal-comments=none --outfile=/out/capture-page.js \
 && npx --yes esbuild@0.28.2 apps/capture-extension/src/server-patches.ts --bundle --format=iife --target=chrome124 --minify --legal-comments=none --outfile=/out/capture-patches.js

# Headless Chromium + Node from the official Playwright image (browser versions match playwright-core).
FROM mcr.microsoft.com/playwright:v1.64.1-noble
WORKDIR /app
COPY apps/renderer/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY apps/renderer/server.mjs apps/renderer/scrape.mjs apps/renderer/capture.mjs apps/renderer/private-ip.mjs apps/renderer/guard-proxy.mjs apps/renderer/snapshot.mjs apps/renderer/live.mjs apps/renderer/recapture.mjs ./
COPY --from=capture /out/capture-page.js /out/capture-patches.js ./
USER pwuser
ENV PORT=3300
EXPOSE 3300
CMD ["node", "server.mjs"]
