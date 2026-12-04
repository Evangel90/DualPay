import path from "node:path";
import type { NextConfig } from "next";

// In the monorepo the single .env lives at the repo root.
try {
  process.loadEnvFile("../../.env");
} catch {
  // No root .env (e.g. inside Docker, where variables come from the environment).
}

const nextConfig: NextConfig = {
  output: "standalone",
  // Trace from the monorepo root so the standalone build includes workspace dependencies.
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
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
