# syntax=docker/dockerfile:1

# Debian slim and not Alpine: argon2 is a native module built for glibc.
# openssl is needed by the Prisma engine, ca-certificates by outgoing TLS.
FROM node:24-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# All dependencies, cached as long as the lockfile does not change.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Generated Prisma client and compiled application (scripts included).
FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

# Delivery step: applies the migrations and seeds the catalogue, then exits.
# It keeps the Prisma CLI and tsx, which the runtime image does not have.
FROM build AS tools
USER node
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed"]

# Production dependencies only. The generated client is copied from the build stage.
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM base AS runtime
ENV NODE_ENV=production
COPY --chown=node:node package.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist/main.js"]
