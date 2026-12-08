import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { cache } from "react";
import { getArticle, getCategoryArticles, getHome, SITE_URL, WIKI_SLUG, type WikiArticle } from "@/server/wiki";
import { Paper, SkipLink, WikiHeader } from "@/components/wiki/WikiChrome";
import { WikiArticleDoc } from "@/components/wiki/WikiArticleDoc";
import { renderWikiMarkdown } from "@/components/wiki/WikiMarkdown";
import { WikiToc } from "@/components/wiki/WikiArticleClient";
import { visibleFigures } from "@/lib/wiki/figures";

export const revalidate = 3600; // literal: Next reads route config statically (same value as REVALIDATE)
// Empty list = nothing built ahead and no BE call during `next build`; each page is rendered whole on its first request and
// then cached (ISR). /wiki has no loading.tsx above it, so a missing page answers a real 404 (not a streamed 200).
export const generateStaticParams = async () => [];

type Props = { params: Promise<{ slug: string }> };

// Looked up before anything streams, so a missing article answers HTTP 404 and a renamed one 308 (design G-6).
const load = cache(async (slug: string): Promise<WikiArticle> => {
  const found = WIKI_SLUG.test(slug) ? await getArticle(slug) : null;
  if (!found) notFound();
  if (found.kind === "MOVED") permanentRedirect(`/wiki/${found.slug}`);
  return found;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await load((await params).slug);
  const title = a.titleEn ? `${a.titleKo}(${a.titleEn})` : a.titleKo;
  const description = (a.seoDescription ?? a.summary).slice(0, 160);
  return {
    title, description,
    alternates: { canonical: `/wiki/${a.slug}` },
    // A page-level openGraph replaces the root one, so the default image is repeated here.
    openGraph: { type: "article", title, description, images: ["/doom.png"], publishedTime: a.firstPublishedAt, modifiedTime: a.updatedAt },
  };
}

export default async function WikiArticlePage({ params }: Props) {
  const a = await load((await params).slug);
  const [home, siblings] = await Promise.all([getHome(), getCategoryArticles(a.category.code)]);
  const figures = visibleFigures(a.figures);
  const { body, toc } = renderWikiMarkdown(a.bodyMd, figures);
  const url = `${SITE_URL}/wiki/${a.slug}`;
  const jsonLd = [
    {
      "@context": "https://schema.org", "@type": "Article", headline: a.titleKo, description: (a.seoDescription ?? a.summary).slice(0, 160),
      datePublished: a.firstPublishedAt, dateModified: a.updatedAt, mainEntityOfPage: url,
      ...(figures[0] ? { image: `${SITE_URL}${figures[0].src}` } : {}), // absolute (design 866)
      author: { "@type": "Organization", name: "데일리 바텐더", url: SITE_URL }, publisher: { "@type": "Organization", name: "데일리 바텐더", url: SITE_URL },
    },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "위키", item: `${SITE_URL}/wiki` },
        { "@type": "ListItem", position: 2, name: a.category.name, item: `${SITE_URL}/wiki/category/${a.category.code}` },
        { "@type": "ListItem", position: 3, name: a.titleKo, item: url },
      ],
    },
  ];
  return (
    <>
      {/* "<" is escaped so article text can never close the script element. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SkipLink />
      <WikiHeader />
      <div className="mx-auto grid max-w-[1280px] gap-6 px-3 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_220px] xl:grid-cols-[220px_minmax(0,1fr)_220px]">
        <nav aria-label="분야" className="hidden xl:block">
          <div className="sticky top-24 text-[15px]">
            <p className="mb-2 text-sm text-white/75">분야</p>
            <ul className="space-y-0.5">
              {(home?.categories ?? []).filter((c) => c.count > 0).map((c) => (
                <li key={c.code}>
                  <Link href={`/wiki/category/${c.code}`} className={`flex min-h-8 items-center gap-1 ${c.code === a.category.code ? "font-semibold text-[#f4e6cc]" : "text-white/80 hover:text-white"}`}>
                    {c.name}<span className="text-sm font-normal text-white/65">{c.count}</span>
                  </Link>
                  {c.code === a.category.code && siblings && (
                    <ul className="mb-2 border-l border-white/25 pl-3">
                      {siblings.map((s) => (
                        <li key={s.slug}>
                          <Link href={`/wiki/${s.slug}`} aria-current={s.slug === a.slug ? "page" : undefined}
                            className={`flex min-h-8 items-center ${s.slug === a.slug ? "font-semibold text-[#e8c88f]" : "text-white/80 hover:text-white"}`}>{s.titleKo}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <main id="wk-main" className="min-w-0">
          <Paper>
            <WikiArticleDoc a={a} body={body} toc={toc} />
          </Paper>
        </main>

        <WikiToc toc={toc} slug={a.slug} />
      </div>
    </>
  );
}
