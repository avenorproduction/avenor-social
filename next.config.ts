import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // @resvg/resvg-js y sharp traen binarios nativos (.node) — no se pueden
  // bundlear, tienen que resolverse como require() normal en runtime
  // (docs/DESIGN_ENGINE.md § 1, renderer de diseños).
  serverExternalPackages: ["@resvg/resvg-js", "sharp"],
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
