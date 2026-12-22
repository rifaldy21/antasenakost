# --- build ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# URL API ditanam saat build (variabel NEXT_PUBLIC_*). .env* tidak ikut ke image (.dockerignore).
# docker build --build-arg NEXT_PUBLIC_API_URL=https://api.antasena.id/api/v1 -t antasena-web .
# STORAGE_ORIGIN = asal object storage (presigned URL) yang diizinkan Content-Security-Policy.
#   --build-arg STORAGE_ORIGIN=https://files.antasena.id
ARG NEXT_PUBLIC_API_URL
ARG STORAGE_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} STORAGE_ORIGIN=${STORAGE_ORIGIN}
RUN test -n "$NEXT_PUBLIC_API_URL" || (echo 'NEXT_PUBLIC_API_URL wajib diisi lewat --build-arg' && exit 1)
RUN test -n "$STORAGE_ORIGIN" || (echo 'STORAGE_ORIGIN wajib diisi lewat --build-arg (foto & unggah diblokir CSP tanpanya)' && exit 1)
RUN npm run build

# --- run ---
FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /app/public ./public
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
CMD ["node", "server.js"]
