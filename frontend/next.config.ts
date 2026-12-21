import type { NextConfig } from "next";

const isStatic = process.env.ARION_STATIC_EXPORT === "true";
const apiUpstream = process.env.ARION_API_UPSTREAM ?? "http://localhost:4310";

const nextConfig: NextConfig = {
  ...(isStatic ? { output: "export" as const } : {}),
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  ...(isStatic
    ? {}
    : {
        async rewrites() {
          return [
            { source: "/api/:path*", destination: `${apiUpstream}/api/:path*` },
            { source: "/uploads/:path*", destination: `${apiUpstream}/uploads/:path*` },
          ];
        },
      }),
};

export default nextConfig;
