import type { NextConfig } from "next";

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3101";
const VENDOR_URL = process.env.NEXT_PUBLIC_VENDOR_URL ?? "http://localhost:3102";

const nextConfig: NextConfig = {
  // Hostinger build servers block Turbopack's helper process port, so run its
  // plugin runtime in worker threads instead (see Hostinger's Next.js 16 guide).
  experimental: {
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Heavy media (75 MB) does not fit the Hostinger file-upload deployment:
  // the archive carries source + small assets only. Missing files fall back to
  // the Vercel deployment, which serves them from its public/ dir. Real files
  // always win over these rewrites, so Vercel behaviour is unchanged.
  async rewrites() {
    const MEDIA_HOST = "https://trae-marketplace.vercel.app";
    const rootMedia = [
      "1-c87513301ac1.jpg", "2-8a41f62bcbff.jpg", "about.jpg", "brand-art.png",
      "h-black-back.jpg", "h-grey-front.jpg", "h-maroon-back.jpg", "h-pink-back.jpg", "h-white-back.jpg",
      "hoodie-back.png", "hoodie-front.png", "hoodie-navy-back.jpg", "hoodie-navy-front.jpg",
      "p-gothic.png", "p-showcase.png", "p-urban.png",
      "preset-1.jpg", "preset-2.jpg", "preset-3.jpg", "preset-4.jpg", "preset-5.jpg", "preset-6.jpg", "preset-7.jpg",
      "preset-8.jpg", "preset-9.jpg", "preset-10.jpg", "preset-11.jpg", "preset-12.jpg", "preset-13.jpg",
    ];
    return [
      { source: "/products/:path*", destination: `${MEDIA_HOST}/products/:path*` },
      ...rootMedia.map((file) => ({ source: `/${file}`, destination: `${MEDIA_HOST}/${file}` })),
    ];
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