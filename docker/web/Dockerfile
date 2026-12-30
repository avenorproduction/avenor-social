# App web Next.js real — distinto del Dockerfile del worker (ese corre
# src/worker/index.ts, no sirve HTTP). NEXT_PUBLIC_SUPABASE_URL/ANON_KEY
# tienen que estar disponibles en tiempo de BUILD (Next.js las inlinea en
# el bundle del cliente, no las lee en runtime) — se escriben acá fijas
# porque son valores públicos por diseño (la anon key respeta RLS, nunca
# es secreta), no hace falta pasarlas como build-arg. La URL pública real
# (HTTPS, vía el proxy Caddy "storage-proxy" ya armado — docs/PROGRESS.md
# 2026-12-29) porque un sitio servido por HTTPS no puede llamar a un
# backend por HTTP plano (mixed content, el browser lo bloquea).
FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    libvips-dev \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .

ENV NEXT_PUBLIC_SUPABASE_URL=https://avenor-social-cdn.2-25-120-117.sslip.io
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk3OTAxMzM3LCJleHAiOjIxMTMyNjEzMzd9.9TRnIjEqTxoFxPoYXVj1D6Z1xYiO4zzsIT-u7f05BLY

RUN npm run build

ENV PORT=3000
EXPOSE 3000
CMD ["npm", "start"]
