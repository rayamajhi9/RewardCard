import type { NextConfig } from "next";

// Every page here reads the signed-in user, so pages render per request.
// Cache Components is left off to keep that simple for now.
const nextConfig: NextConfig = {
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
