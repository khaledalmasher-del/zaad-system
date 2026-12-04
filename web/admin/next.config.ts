import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  ...(process.env.ZAAD_PAGES_BUILD === "1"
    ? {
        basePath: "/zaad-system/admin",
        assetPrefix: "/zaad-system/admin",
      }
    : {}),
  images: { unoptimized: true },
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
