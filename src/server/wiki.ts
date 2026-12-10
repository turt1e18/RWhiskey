import "server-only";
import { backendBase } from "@/server/cocktailCatalog";
import type { WikiFigureData } from "@/lib/wiki/figures";

// Public wiki reads (design G-6): server only, no cookies, ISR data cache tagged for the operator's revalidate route.
export interface WikiCategory { code: string; name: string; description: string; count: number }
export interface WikiSummary {
  slug: string; titleKo: string; titleEn?: string | null; type: "TERM" | "GUIDE" | "COMPARISON";
  category: { code: string; name: string }; summary: string; updatedAt: string;
}
export interface WikiHome { categories: WikiCategory[]; beginner: WikiSummary[]; recent: WikiSummary[] }
export interface WikiSource { title: string; publisher?: string | null; url?: string | null; kind?: string | null; checkedAt?: string | null }
export interface WikiArticle {
  kind: "ARTICLE"; slug: string; titleKo: string; titleEn?: string; aliases: string[]; type: WikiSummary["type"];
  category: { code: string; name: string }; summary: string; seoDescription?: string; bodyMd: string; sources: WikiSource[];
  related: (WikiSummary & { note?: string | null })[]; cta?: { code: string; text: string }; figures?: WikiFigureData[];
  firstPublishedAt: string; updatedAt: string; reviewedAt?: string; revisionNo: number;
}
export type WikiArticleResult = WikiArticle | { kind: "MOVED"; slug: string };

// One tag for every wiki read: the operator's revalidate route clears it after each publish (small wiki, cheap to rebuild).
export const REVALIDATE = 3600;

/** null = 404 from the BE (missing, draft, archived or the wiki flag is off). Any other failure throws so ISR keeps the last good page. */
async function read<T>(path: string, tags: string[]): Promise<T | null> {
  const base = backendBase();
  if (!base) throw new Error("wiki backend is not configured");
  const res = await fetch(base + path, { next: { revalidate: REVALIDATE, tags }, signal: AbortSignal.timeout(4000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`wiki backend ${res.status}`);
  return (await res.json()) as T;
}

export const getHome = () => read<WikiHome>("/api/wiki/home", ["wiki"]);
export const getArticle = (slug: string) =>
  read<WikiArticleResult>(`/api/wiki/articles/${encodeURIComponent(slug)}`, ["wiki"]);
export const getSlugs = () => read<{ items: { slug: string; updatedAt: string }[] }>("/api/wiki/slugs", ["wiki"]);

/** Every published article of one category (BE pages of 50). */
export async function getCategoryArticles(code: string): Promise<WikiSummary[] | null> {
  const items: WikiSummary[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: WikiSummary[]; nextCursor: string | null } | null = await read(
      `/api/wiki/articles?category=${encodeURIComponent(code)}&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, ["wiki"]);
    if (!page) return null;
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && items.length < 1000);
  return items.sort((a, b) => a.titleKo.localeCompare(b.titleKo, "ko"));
}

export { WIKI_SLUG, SERVICE_NOTE, day } from "@/lib/wiki/format";
export const SITE_URL = "https://turt1e18.work";

/** The revalidate route trusts only what the BE says about this cookie (the BE checks users.type on every admin call too). */
export async function isOperator(cookie: string | null, fetcher: typeof fetch = fetch): Promise<boolean> {
  const base = backendBase();
  if (!cookie || !base) return false;
  try {
    const res = await fetcher(base + "/api/auth/me", { headers: { Cookie: cookie }, cache: "no-store", signal: AbortSignal.timeout(4000) });
    return res.ok && (await res.json())?.operator === true;
  } catch { return false; }
}
