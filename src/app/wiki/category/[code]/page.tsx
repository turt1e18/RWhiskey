import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getCategoryArticles, getHome } from "@/server/wiki";
import { ArticleRow, Breadcrumb, CategoryChips, Paper, SkipLink, WikiHeader } from "@/components/wiki/WikiChrome";

export const revalidate = 3600; // literal: Next reads route config statically (same value as REVALIDATE)
// Empty list = nothing built ahead and no BE call during `next build`; each page is rendered whole on its first request and
// then cached (ISR). /wiki has no loading.tsx above it, so a missing page answers a real 404 (not a streamed 200).
export const generateStaticParams = async () => [];

type Props = { params: Promise<{ code: string }> };

const load = cache(async (code: string) => {
  const home = await getHome();
  const category = home?.categories.find((c) => c.code === code);
  if (!home || !category) notFound();
  return { home, category };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await load((await params).code);
  return {
    title: `${category.name} — 위키`,
    description: category.description,
    alternates: { canonical: `/wiki/category/${category.code}` },
    // Thin lists stay out of the index until they hold 5 public articles (design F-1).
    robots: category.count < 5 ? { index: false, follow: true } : undefined,
  };
}

export default async function WikiCategoryPage({ params }: Props) {
  const { home, category } = await load((await params).code);
  const list = (await getCategoryArticles(category.code)) ?? [];
  return (
    <>
      <SkipLink />
      <WikiHeader />
      <main id="wk-main" className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div className="px-5 py-7 sm:px-10">
            <Breadcrumb items={[{ label: "위키", href: "/wiki" }, { label: category.name }]} />
            <h1 className="wk-serif mt-3 text-2xl font-bold text-[#3e2a1e]">{category.name}</h1>
            <p className="mt-1 text-[15px] text-[#4a3a2e]">{category.description}</p>
            {list.length > 0 ? (
              <>
                <p className="mt-4 text-sm text-[#4a3a2e]">문서 {list.length}개 · 가나다순</p>
                <ul className="mt-1">{list.map((a) => <ArticleRow key={a.slug} a={a} />)}</ul>
              </>
            ) : (
              <p className="mt-6 rounded border border-dashed border-[#3e2a1e]/30 p-5 text-[15px] text-[#3e2a1e]">이 분야에는 아직 공개한 문서가 없어요.</p>
            )}
            <h2 className="mt-8 text-sm font-semibold text-[#3e2a1e]">다른 분야</h2>
            <div className="mt-2"><CategoryChips categories={home.categories.filter((c) => c.count > 0)} current={category.code} /></div>
          </div>
        </Paper>
      </main>
    </>
  );
}
