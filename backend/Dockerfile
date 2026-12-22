# Image produksi backend API (S0-04.3).
# Build:  docker build -t antasena-api ./backend
# Migrasi dijalankan terpisah sebelum rilis: docker run --rm --env-file .env antasena-api npx prisma migrate deploy
FROM node:20-alpine AS build
WORKDIR /app
# python3/make/g++: argon2 dikompilasi dari source (prebuild musl-nya crash di Alpine terbaru).
RUN apk add --no-cache openssl python3 make g++
# Header Node sudah ada di image (/usr/local/include/node): node-gyp tidak perlu mengunduhnya dari
# unofficial-builds.nodejs.org (sering timeout dari jaringan server).
ENV npm_config_nodedir=/usr/local
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:20-alpine AS run
WORKDIR /app
RUN apk add --no-cache openssl libstdc++ && addgroup -S app && adduser -S app -G app
ENV NODE_ENV=production PORT=4000 TZ=Asia/Jakarta
COPY --from=build --chown=app:app /app/package.json ./
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/dist ./dist
USER app
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:4000/api/v1/health || exit 1
CMD ["node", "dist/main.js"]
