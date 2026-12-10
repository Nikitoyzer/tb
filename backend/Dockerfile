# Multi-stage Dockerfile. Build context = repo root (railway default).
FROM node:20-alpine AS deps
WORKDIR /app
COPY backend/package.json backend/package-lock.json* ./
RUN npm install --omit=dev

FROM node:20-alpine
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=deps /app/node_modules ./node_modules
COPY backend/package.json ./
COPY backend/prisma ./prisma
RUN npx prisma generate --schema=prisma/schema.postgres.prisma
COPY backend/src ./src
COPY backend/scripts ./scripts
COPY backend/public ./public

ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "run", "start:prod"]
