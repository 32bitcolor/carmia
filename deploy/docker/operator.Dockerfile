# syntax=docker/dockerfile:1
# Carmia operator (apps/operator): the hosted service's private admin app. No dependencies beyond Node.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
COPY apps/operator/package.json apps/operator/LICENSE ./
COPY apps/operator/src ./src
COPY apps/operator/public ./public
USER node
ENV NODE_ENV=production OPERATOR_BIND=0.0.0.0:3400
EXPOSE 3400
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3400/healthz >/dev/null || exit 1
# Node 24 runs TypeScript directly (type stripping).
CMD ["node", "src/server.ts"]
