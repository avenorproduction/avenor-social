# App web Next.js real — distinto del Dockerfile del worker (ese corre
# src/worker/index.ts, no sirve HTTP). Variables NEXT_PUBLIC_* tienen que
# estar disponibles en tiempo de BUILD (Next.js las inlinea en el bundle
# del cliente, no las lee en runtime) — por eso son ARG/ENV acá, no solo
# env del contenedor en runtime.
FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    libvips-dev \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .

ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY

RUN npm run build

ENV PORT=3000
EXPOSE 3000
CMD ["npm", "start"]
