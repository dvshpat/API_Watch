FROM node:26-bookworm-slim AS manifests
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM manifests AS build
RUN npm ci --include=dev
COPY tsconfig.base.json ./
COPY apps/api ./apps/api
COPY apps/web ./apps/web
COPY packages/shared ./packages/shared
RUN npm run build

FROM manifests AS production
ENV NODE_ENV=production
RUN npm ci --omit=dev --workspace=@apiwatch/api --workspace=@apiwatch/shared && npm cache clean --force
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist

USER node
CMD ["node", "apps/api/dist/server.mjs"]
