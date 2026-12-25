FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/api/prisma apps/api/prisma
RUN npm ci && ./node_modules/.bin/prisma generate --schema apps/api/prisma/schema.prisma
COPY apps/api/src apps/api/src
COPY apps/api/tsconfig.json apps/api/tsconfig.json
COPY apps/web/index.html apps/web/tsconfig*.json apps/web/*.config.* apps/web/
COPY apps/web/src apps/web/src
COPY apps/web/public apps/web/public
RUN npm run build

FROM node:22-bookworm-slim AS api
ENV NODE_ENV=production
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN PRISMA_SKIP_POSTINSTALL_GENERATE=true npm ci --omit=dev --workspace apps/api --include-workspace-root=false --ignore-scripts
COPY --from=build /app/node_modules/.prisma /app/node_modules/.prisma
COPY --from=build /app/apps/api/dist /app/apps/api/dist
USER node
CMD ["node", "apps/api/dist/server.js"]

FROM caddy:2-alpine AS edge
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
