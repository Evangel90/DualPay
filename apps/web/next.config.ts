import type { NextConfig } from "next";

// In the monorepo the single .env lives at the repo root.
try {
  process.loadEnvFile("../../.env");
} catch {
  // No root .env (e.g. inside Docker, where variables come from the environment).
}

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["postgres"],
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
