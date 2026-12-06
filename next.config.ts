import type { NextConfig } from "next";
import { BLOCKED_BOTS_UA_PATTERN } from "./lib/bots";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "s4.anilist.co",
      },
    ],
  },
  async rewrites() {
    const has = [
      {
        type: "header" as const,
        key: "user-agent",
        value: BLOCKED_BOTS_UA_PATTERN,
      },
    ];

    return {
      beforeFiles: [
        "/media/:path*",
        "/character/:path*",
        "/staff/:path*",
        "/browse",
        "/schedule",
        "/api/:path*",
      ].map((source) => ({
        source,
        has,
        destination: "/bot-blocked.txt",
      })),
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
