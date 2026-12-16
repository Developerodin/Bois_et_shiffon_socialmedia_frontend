import type { NextConfig } from "next";

// The Server's address. In production the load balancer sends /api/* to the Server before it reaches this app, so the
// rewrite below only serves local dev; server components call SERVER_URL directly (lib/server-fetch.ts).
if (process.env.VISUAL === "1" && !process.env.SERVER_URL) throw new Error("VISUAL=1 needs SERVER_URL: the throwaway server, never 3101.");
const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:3101";

const nextConfig: NextConfig = {
  env: { WEB_VERSION: process.env.npm_package_version ?? "dev" },
  output: "standalone",
  // The dev badge would sit on every screenshot (playwright.visual.config.ts).
  ...(process.env.VISUAL === "1" && { devIndicators: false as const }),
  // This repo is its own project root. Pinned explicitly: while the folder still sits inside the old monorepo, Next
  // would otherwise pick the parent's lockfile and trace (and nest the standalone output) from there.
  outputFileTracingRoot: __dirname,
  turbopack: {
    root: __dirname,
  },
  experimental: {
    // The dev proxy otherwise cuts a request after 30 s; chat streams and agent runs take up to 300 s.
    proxyTimeout: 330_000,
    // Dev only: the devtools segment explorer wraps segments differently on the server and the client, which shifted
    // React ids and made the top bar's menus (Radix trigger ids) fail hydration. Nothing in production uses it.
    devtoolSegmentExplorer: false,
  },
  // Refuses framing. Here and not in middleware.ts, which would hide the script nonce from Next (see withSecurityHeaders there).
  async headers() {
    return [{ source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${SERVER_URL}/api/:path*` }];
  },
};

export default nextConfig;
