# Cockpit (Next.js, standalone output). Build context is the repository root (npm workspaces).
FROM node:22-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/web --include-workspace-root
COPY apps/web apps/web
RUN npm run build -w apps/web

FROM node:22-bookworm-slim
WORKDIR /repo
ENV NODE_ENV=production PORT=3210 HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
EXPOSE 3210
USER node
CMD ["node", "apps/web/server.js"]
