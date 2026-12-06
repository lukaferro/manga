import type { MetadataRoute } from "next";
import { BLOCKED_BOTS } from "@/lib/bots";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: BLOCKED_BOTS,
        disallow: "/",
      },
      {
        userAgent: "*",
        allow: "/",
        // /media/ is disallowed to stop crawler-driven ISR writes on unbounded
        // AniList detail pages (SEO trade-off; remove "/media/" to re-enable indexing).
        disallow: [
          "/api/",
          "/my-list",
          "/media/",
          "/character/",
          "/staff/",
          "/_next/image",
          "/*?*",
        ],
      },
    ],
  };
}
