# syntax=docker/dockerfile:1
# Player image: builds the static learner runtime and serves it with nginx.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
RUN npm i -g pnpm@11.10.0 >/dev/null
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/player ./apps/player
COPY examples ./examples
RUN pnpm install --frozen-lockfile --filter "@carmia/player..." && pnpm --filter @carmia/player build
# The public showcase course, served at /demo/tour/.
RUN pnpm --filter @carmia/player build:tour && rm -rf apps/player/dist-tour/golden

FROM nginx:1.31-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/player/dist /usr/share/nginx/html
COPY --from=build /repo/apps/player/dist-tour /usr/share/nginx/html/tour
ARG GIT_SHA=dev
RUN echo "{\"sha\":\"${GIT_SHA}\"}" > /usr/share/nginx/html/version.json
