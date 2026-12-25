import type { NextConfig } from "next";

const isApkBuild = process.env.BUILD_TARGET === "apk";

const nextConfig: NextConfig = {
  ...(isApkBuild
    ? {
        output: "export",
        trailingSlash: true,
      }
    : {}),
  images: {
    unoptimized: true,
  },
  ...(!isApkBuild
    ? {
        async headers() {
          return [
            {
              source: "/sw.js",
              headers: [
                {
                  key: "Cache-Control",
                  value: "no-cache, no-store, must-revalidate",
                },
                {
                  key: "Service-Worker-Allowed",
                  value: "/",
                },
              ],
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
