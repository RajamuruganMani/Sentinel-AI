import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true" ? "export" : "standalone",
  basePath: process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true" ? "/Sentinel-AI" : undefined,
  assetPrefix: process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true" ? "/Sentinel-AI" : undefined,
  trailingSlash: process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true" ? true : undefined,
  cacheComponents: process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true" ? false : true,
  partialPrefetching: process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true" ? false : true,
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...((process.env.NEXT_PUBLIC_SENTINEL_DEMO === "true") ? {} : {
  async rewrites() {
    const backend = process.env.SENTINEL_BACKEND_URL ?? "http://127.0.0.1:8000";
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backend}/api/v1/:path*`,
      },
    ];
  },
  }),
};

export default nextConfig;
