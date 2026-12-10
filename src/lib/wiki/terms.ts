// Service → wiki term links (design F-2): fixed FE map, linked only when the slug is published.
export const WIKI_TERMS = {
  maturationCask: "maturation-cask",
  finishCask: "cask-finishing",
  aroma: "flavor-words",
  notes: "nose-palate-finish",
  shake: "shake",
  stir: "stir",
} as const;
export type WikiTerm = keyof typeof WIKI_TERMS;

// Not after another Hangul letter, so "마스터" is not "스터"; "셰이커" never matches "셰이크".
// "스터" only before a verb ending or the end of a phrase, so "스터디" or "스터핑" stay text.
const METHOD_WORD = /(?<![가-힣])(셰이크|쉐이크|스터(?=[하해한합]|$|[\s,.!)]))/g;
const METHOD_TERM: Record<string, WikiTerm> = { 셰이크: "shake", 쉐이크: "shake", 스터: "stir" };

export type MethodPart = string | { word: string; slug: string };

/** Cocktail method step → text pieces with the first published shake/stir word as a link. */
export function splitMethod(text: string, published: ReadonlySet<string>): MethodPart[] {
  const parts: MethodPart[] = [];
  const used = new Set<string>();
  let last = 0;
  for (const m of text.matchAll(METHOD_WORD)) {
    const slug = WIKI_TERMS[METHOD_TERM[m[1]]];
    if (!published.has(slug) || used.has(slug)) continue;
    used.add(slug);
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ word: m[1], slug });
    last = m.index + m[1].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Published slugs from the public list; any failure (wiki off = 404, network) means no links. */
export async function fetchPublishedSlugs(fetcher: typeof fetch, base: string): Promise<Set<string>> {
  try {
    const res = await fetcher(`${base}/api/wiki/slugs`, { credentials: "omit" });
    if (!res.ok) return new Set();
    const body = (await res.json()) as { items?: { slug: string }[] };
    return new Set((body.items ?? []).map((i) => i.slug));
  } catch {
    return new Set();
  }
}
