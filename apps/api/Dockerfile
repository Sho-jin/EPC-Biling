FROM node:20-alpine AS builder
WORKDIR /app
# Enable corepack and pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate
# Copy entire monorepo (needed for shared packages)
COPY . .
# Install dependencies and build the API
RUN pnpm install --frozen-lockfile && pnpm --filter @epc-billflow/api build

# Production image
FROM node:20-alpine
WORKDIR /app
# Copy built artifacts and production node_modules from builder
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3000
CMD ["node", "dist/main.js"]