ARG WEB_BASE=node:20-alpine
FROM node:24-alpine AS dependencies
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --ignore-scripts --no-fund --no-audit

FROM dependencies AS migrate
COPY prisma.config.ts ./
COPY prisma ./prisma
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM migrate AS generated
RUN npx --offline prisma generate

FROM generated AS maintenance
COPY tsconfig.json ./
COPY src/lib ./src/lib
COPY scripts/owner.ts ./scripts/

FROM generated AS worker-build
COPY tsconfig.json ./
COPY src ./src
RUN ./node_modules/.bin/esbuild src/worker/index.ts --bundle --platform=node --target=node24 \
    --format=esm --external:pg-native --outfile=worker.mjs \
    --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"

FROM generated AS build
COPY . .
RUN npm run build

FROM node:24-alpine AS worker
WORKDIR /app
ENV NODE_ENV=production
COPY --from=worker-build /app/worker.mjs ./
COPY public/fonts ./public/fonts
USER node
CMD ["node", "worker.mjs"]

FROM ${WEB_BASE} AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN mkdir -p /app/.uploads && chown node:node /app/.uploads
USER node
EXPOSE 3000
CMD ["node", "server.js"]
