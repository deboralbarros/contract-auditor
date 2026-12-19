# API (NestJS BFF). Build context is the repository root (npm workspaces).
FROM node:22-bookworm-slim
WORKDIR /repo
ENV NODE_ENV=development
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --include-workspace-root
COPY apps/api apps/api
# `prisma generate` only needs the URLs to exist, it never connects.
RUN SOURCE_DATABASE_URL=postgresql://build AUDIT_DATABASE_URL=postgresql://build npm run build -w apps/api
WORKDIR /repo/apps/api
ENV NODE_ENV=production
EXPOSE 3001
USER node
CMD ["node", "dist/main.js"]
