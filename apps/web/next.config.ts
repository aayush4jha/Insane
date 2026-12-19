import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
  },
  // Ship-first: don't block production build on lint/type strictness.
  // Local `pnpm typecheck` + `pnpm test` stay the gate for merging to main.
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
};

export default config;
