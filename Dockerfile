# Build the Vue app, build the Nest app, then run Nest serving both on one port.
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build            # writes to /backend/public (see vite.config.ts)

FROM node:22-alpine AS api
WORKDIR /backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY --from=api /backend/dist ./dist
COPY --from=api /backend/migrations ./migrations
COPY --from=web /backend/public ./public
EXPOSE 4001
USER node
CMD ["node", "dist/main.js"]
