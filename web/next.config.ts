import type { NextConfig } from "next";

// Cache Components is intentionally OFF. Railway builds cannot reach the private
// Go API, and fixture mode derives "today" from the clock, which Cache Components
// treats as synchronous I/O during prerendering. Pages render on request and are
// cached with fetch tags (lib/api.ts). The worker invalidates those tags through
// /api/revalidate.
const nextConfig: NextConfig = {
  poweredByHeader: false,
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
