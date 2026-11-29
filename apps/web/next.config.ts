import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
    // Una página ya visitada se muestra al volver, sin la pantalla de carga.
    staleTimes: { dynamic: 1800 },
  },
  async headers() {
    return ["/images/roulette/:path*", "/images/slots/controls/frost/:path*"].map(source => ({
      source,
      headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
    }));
  },
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@homebet/proveedores"],
  allowedDevOrigins: ["*.localhost"],
  turbopack: {
    rules: {
      "*.css": {
        // CSS Modules must keep their filename so Turbopack exports the local class names.
        condition: { not: { path: "*.module.css" } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
