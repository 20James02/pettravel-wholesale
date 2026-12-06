import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/danh-muc/",
          "/san-pham/",
          "/chinh-sach-si",
          "/kien-thuc",
          "/kien-thuc/",
        ],
        disallow: [
          "/admin",
          "/admin/",
          "/api/",
          "/checkout",
          "/orders",
          "/orders/",
          "/account",
          "/quick-order",
          "/login",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
