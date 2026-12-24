# Worker de BullMQ (Fase 3 ítem 5, ARCHITECTURE.md § "Worker service") —
# reusa el mismo código de agentes/pipelines que la app Next.js, así que se
# instalan TODAS las dependencias (incluye satori/resvg/sharp, necesarias
# porque el Director a Nivel 2 también renderiza diseño). No corre Next.js
# acá — distinto proceso/contenedor que el server web.
FROM node:22-slim

# sharp y resvg-js necesitan libs nativas del sistema.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libvips-dev \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .

CMD ["npx", "tsx", "src/worker/index.ts"]
