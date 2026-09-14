FROM node:22-alpine AS deps
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /src
COPY --from=deps /src/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY --from=builder /src/public ./public
COPY --from=builder --chown=appuser:appgroup /src/.next/standalone ./
COPY --from=builder --chown=appuser:appgroup /src/.next/static ./.next/static

USER appuser
EXPOSE 3000

ENTRYPOINT ["node", "server.js"]
