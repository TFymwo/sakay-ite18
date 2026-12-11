FROM node:24-bookworm-slim AS frontend
WORKDIR /app/sakay/sakay/website
COPY sakay/sakay/website/package*.json ./
RUN npm ci
COPY sakay/sakay/website/ ./
RUN npm run build

FROM node:24-bookworm-slim AS backend
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package*.json ./
COPY backend/prisma ./prisma
RUN npm ci
COPY backend/src ./src
COPY backend/tsconfig.json ./
RUN npm run build

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=frontend /app/sakay/sakay/website/.output ./sakay/sakay/website/.output
COPY --from=backend /app/backend ./backend
COPY deployment/serve.mjs deployment/container-entry.sh ./deployment/
ENV NODE_ENV=production PORT=10000 SAKAY_GATEWAY_HOST=0.0.0.0
USER node
EXPOSE 10000
CMD ["sh","deployment/container-entry.sh"]
