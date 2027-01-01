FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# Install workspace dependencies first for better layer caching.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
COPY scripts ./scripts
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# NEXT_PUBLIC_* values are inlined at build time. Point this at the public
# game server URL (for example https://game.example.com).
ARG NEXT_PUBLIC_GAME_SERVER_URL=http://localhost:2567
ENV NEXT_PUBLIC_GAME_SERVER_URL=$NEXT_PUBLIC_GAME_SERVER_URL
RUN pnpm --filter @maju-ng/web build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app
COPY --from=build /app /app
EXPOSE 3000
USER node
CMD ["pnpm", "--filter", "@maju-ng/web", "start"]
