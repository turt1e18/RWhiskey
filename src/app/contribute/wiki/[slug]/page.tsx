import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { getArticle, WIKI_SLUG, type WikiArticle } from "@/server/wiki";
import { renderWikiMarkdown } from "@/components/wiki/WikiMarkdown";
import RequestForm from "./RequestForm";

type Props = { params: Promise<{ slug: string }> };

// Only published articles take requests (the BE checks again); a renamed article sends the form to its new address.
const load = cache(async (slug: string): Promise<WikiArticle> => {
  const found = WIKI_SLUG.test(slug) ? await getArticle(slug) : null;
  if (!found) notFound();
  if (found.kind === "MOVED") permanentRedirect(`/contribute/wiki/${found.slug}`);
  return found;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await load((await params).slug);
  return { title: `정보 수정 요청 · ${a.titleKo}`, robots: { index: false, follow: false } };
}

export default async function WikiRequestPage({ params }: Props) {
  const a = await load((await params).slug);
  const { toc } = renderWikiMarkdown(a.bodyMd);
  return <RequestForm slug={a.slug} titleKo={a.titleKo} sections={toc} />;
}
