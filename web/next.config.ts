import type { NextConfig } from "next";

// Every app page is personal and renders on request (session cookie, profile locale), so Cache
// Components stays off. The build never talks to the Go API or the database.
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
