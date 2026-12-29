import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // @resvg/resvg-js y sharp traen binarios nativos (.node) — no se pueden
  // bundlear, tienen que resolverse como require() normal en runtime
  // (docs/DESIGN_ENGINE.md § 1, renderer de diseños). ffmpeg-static calcula
  // la ruta a su binario con __dirname en el módulo — Turbopack lo reescribe
  // y la ruta queda rota (bug real encontrado en vivo 2026-12-28: "spawn
  // \ROOT\node_modules\ffmpeg-static\ffmpeg.exe ENOENT" al generar un reel
  // desde la Server Action, no desde el worker tsx sin bundlear).
  serverExternalPackages: ["@resvg/resvg-js", "sharp", "ffmpeg-static"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
