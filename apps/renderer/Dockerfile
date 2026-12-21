# Headless Chromium + Node from the official Playwright image (browser versions match playwright-core).
FROM mcr.microsoft.com/playwright:v1.64.1-noble
WORKDIR /app
COPY apps/renderer/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY apps/renderer/server.mjs apps/renderer/scrape.mjs apps/renderer/capture.mjs apps/renderer/private-ip.mjs apps/renderer/guard-proxy.mjs apps/renderer/snapshot.mjs apps/renderer/live.mjs ./
USER pwuser
ENV PORT=3300
EXPOSE 3300
CMD ["node", "server.mjs"]
