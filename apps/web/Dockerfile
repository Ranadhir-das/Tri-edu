# Tri - Edu Web Production Image (Next.js 16 + pnpm Monorepo + Non-Root)
FROM node:24-alpine AS builder

ENV PNPM_HOME="/pnpm" \
    PATH="/pnpm:$PATH" \
    NEXT_TELEMETRY_DISABLED=1

RUN corepack enable

WORKDIR /workspace

# Copy workspace manifests & lockfile for reproducible install
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/api-client/package.json packages/api-client/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile --filter @edtech/web...

# Copy shared packages and web source
COPY packages/design-tokens packages/design-tokens
COPY packages/api-client packages/api-client
COPY apps/web apps/web

ARG BACKEND_INTERNAL_URL=http://backend:8000
ENV BACKEND_INTERNAL_URL=${BACKEND_INTERNAL_URL}

RUN pnpm --filter @edtech/web build

FROM node:24-alpine AS runtime

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME="0.0.0.0" \
    PORT=3000

RUN apk add --no-cache curl

WORKDIR /workspace

COPY --from=builder --chown=node:node /workspace/package.json ./
COPY --from=builder --chown=node:node /workspace/pnpm-workspace.yaml ./
COPY --from=builder --chown=node:node /workspace/node_modules ./node_modules
COPY --from=builder --chown=node:node /workspace/packages ./packages
COPY --from=builder --chown=node:node /workspace/apps/web/package.json ./apps/web/package.json
COPY --from=builder --chown=node:node /workspace/apps/web/node_modules ./apps/web/node_modules
COPY --from=builder --chown=node:node /workspace/apps/web/next.config.ts ./apps/web/next.config.ts
COPY --from=builder --chown=node:node /workspace/apps/web/public ./apps/web/public
COPY --from=builder --chown=node:node /workspace/apps/web/.next ./apps/web/.next

USER node

EXPOSE 3000

HEALTHCHECK --interval=20s --timeout=5s --start-period=25s --retries=3 \
    CMD curl -fsS http://127.0.0.1:3000/login >/dev/null || exit 1

WORKDIR /workspace/apps/web
CMD ["./node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
