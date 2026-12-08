import type { NextConfig } from "next";

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3101";
const VENDOR_URL = process.env.NEXT_PUBLIC_VENDOR_URL ?? "http://localhost:3102";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The admin and vendor portals are now separate deployments. Keep old
  // bookmarks and search results working by redirecting them to the new apps.
  async redirects() {
    return [
      { source: "/admin", destination: `${ADMIN_URL}/admin/dashboard`, permanent: false },
      { source: "/admin/:path*", destination: `${ADMIN_URL}/admin/:path*`, permanent: false },
      { source: "/vendor", destination: `${VENDOR_URL}/vendor`, permanent: false },
      { source: "/vendor/:path*", destination: `${VENDOR_URL}/vendor/:path*`, permanent: false },
    ];
  },
};

export default nextConfig;