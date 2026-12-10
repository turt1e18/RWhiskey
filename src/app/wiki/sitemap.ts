import type { MetadataRoute } from "next";
import { getHome, getSlugs, SITE_URL } from "@/server/wiki";

// Served at /wiki/sitemap.xml (design H-4). Per request so the build never calls the BE; reads are cached for an hour.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [home, slugs] = await Promise.all([getHome(), getSlugs()]);
  if (!home || !slugs) return [];
  return [
    { url: `${SITE_URL}/wiki` },
    ...home.categories.filter((c) => c.count >= 5).map((c) => ({ url: `${SITE_URL}/wiki/category/${c.code}` })),
    // lastmod is the published revision time only (Google trusts it only when it is accurate).
    ...slugs.items.map((s) => ({ url: `${SITE_URL}/wiki/${s.slug}`, lastModified: s.updatedAt })),
  ];
}
