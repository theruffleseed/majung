import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The production cPanel host has an LVE memory cap; keep webpack builds
  // single-process and lower-memory so the WASM SWC fallback fits.
  experimental: {
    webpackMemoryOptimizations: true,
    // A separate build worker doubles the cPanel LVE memory footprint and gets
    // SIGKILLed; run webpack inside the main build process instead.
    webpackBuildWorker: false,
    cpus: 1,
  },
  // The shared cPanel LVE memory cap kills the build during Next's in-process
  // type check; deployments set NEXT_SKIP_TYPECHECK=1 and run tsc separately.
  typescript: process.env.NEXT_SKIP_TYPECHECK === "1" ? { ignoreBuildErrors: true } : undefined,
  webpack(config, { dev }) {
    // The SWC minifier's WASM heap pushes the constrained cPanel build over
    // its memory cap; allow skipping it for that host while local builds minify.
    if (!dev && process.env.NEXT_SKIP_MINIFY === "1") {
      config.optimization = { ...config.optimization, minimize: false };
    }
    return config;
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
