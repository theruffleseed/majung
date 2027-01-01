FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
COPY scripts ./scripts
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# Generate the Prisma client for the runtime platform. The schema lists the
# x64 and arm64 Debian OpenSSL 3 targets used by this image.
RUN pnpm --filter @maju-ng/game-server prisma:generate

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app
COPY --from=build /app /app
ENV PORT=2567
ENV HOST=0.0.0.0
EXPOSE 2567
USER node
# Apply pending Prisma migrations when a database is configured, then start the
# server. Without DATABASE_URL the game server runs in memory.
CMD ["sh", "-c", "if [ -n \"$DATABASE_URL\" ]; then pnpm --filter @maju-ng/game-server prisma:migrate || exit 1; fi; exec pnpm --filter @maju-ng/game-server start"]
