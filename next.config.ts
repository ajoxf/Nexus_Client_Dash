import type { NextConfig } from "next";

// No framework-level caching: every signed-in page is rendered fresh per request,
// so one person's data can never be served from a cache to another.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/((?!_next/static|_next/image|favicon.ico).*)", headers: [...securityHeaders, { key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;
