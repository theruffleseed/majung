import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The production cPanel host has an LVE memory cap; keep webpack builds
  // single-process and lower-memory so the WASM SWC fallback fits.
  experimental: {
    webpackMemoryOptimizations: true,
    cpus: 1,
  },
  // Workspace packages ship TypeScript source; Next compiles them directly.
  transpilePackages: [
    "@maju-ng/avatar-physics",
    "@maju-ng/avatar-system",
    "@maju-ng/mahjong-engine",
    "@maju-ng/rulesets",
    "@maju-ng/shared-types",
    "@maju-ng/ui",
  ],
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/physics/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
