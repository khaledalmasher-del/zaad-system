import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.ZAAD_PAGES_BUILD === "1"
    ? {
        output: "export",
        basePath: "/zaad-system/restaurant",
        assetPrefix: "/zaad-system/restaurant",
        images: { unoptimized: true },
      }
    : {}),
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
