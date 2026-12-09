import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Hide the Next.js badge that sits in a corner of the page during development. Errors still show.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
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
