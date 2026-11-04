# syntax=docker/dockerfile:1
# Player image: builds the static learner runtime and serves it with nginx.
FROM node:24-alpine AS build
RUN npm i -g pnpm@11 >/dev/null
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/player ./apps/player
COPY examples ./examples
RUN pnpm install --frozen-lockfile --filter "@courseforge/player..." && pnpm --filter @courseforge/player build
# The public showcase course, served at /demo/tour/.
RUN pnpm --filter @courseforge/player build:tour && rm -rf apps/player/dist-tour/golden

FROM nginx:1.29-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/player/dist /usr/share/nginx/html
COPY --from=build /repo/apps/player/dist-tour /usr/share/nginx/html/tour
ARG GIT_SHA=dev
RUN echo "{\"sha\":\"${GIT_SHA}\"}" > /usr/share/nginx/html/version.json
