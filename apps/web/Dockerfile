# Build from the repository root:  docker build -f apps/web/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/sdk/package.json packages/sdk/
COPY packages/mcp/package.json packages/mcp/
COPY examples/package.json examples/
RUN pnpm install --frozen-lockfile --filter @dualpay/web...
COPY apps/web apps/web
# The API reference at /docs is rendered from docs/API.md at build time.
COPY docs docs
ENV NEXT_TELEMETRY_DISABLED=1
# Public values are inlined into the browser bundle, so they must be present at build time.
ARG NEXT_PUBLIC_PRIVY_APP_ID
ARG NEXT_PUBLIC_AEVUM_RPC_URL
ENV NEXT_PUBLIC_PRIVY_APP_ID=$NEXT_PUBLIC_PRIVY_APP_ID NEXT_PUBLIC_AEVUM_RPC_URL=$NEXT_PUBLIC_AEVUM_RPC_URL
RUN pnpm --filter @dualpay/web build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
ENV RUN_MIGRATIONS=1 MIGRATIONS_DIR=/app/apps/web/drizzle
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
COPY --from=build /repo/apps/web/drizzle ./apps/web/drizzle
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
