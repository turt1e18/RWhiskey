import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getHome } from "@/server/wiki";
import { Paper, SkipLink, WikiHeader } from "@/components/wiki/WikiChrome";
import WikiSearch from "@/components/wiki/WikiSearch";

// Per request: the query comes from the URL, and the build must never call the BE.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ q?: string | string[]; category?: string | string[] }> };
const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? "";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = one((await searchParams).q).trim().slice(0, 50);
  return { title: q ? `"${q}" 검색` : "위키 검색", robots: { index: false, follow: true }, alternates: { canonical: "/wiki/search" } };
}

export default async function WikiSearchPage({ searchParams }: Props) {
  const home = await getHome();
  if (!home) notFound();
  const sp = await searchParams;
  const category = one(sp.category);
  return (
    <>
      <SkipLink />
      <WikiHeader search={false} />
      <main id="wk-main" className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div className="px-5 py-7 sm:px-10">
            <h1 className="sr-only">위키 검색</h1>
            <WikiSearch categories={home.categories.filter((c) => c.count > 0)} initialQuery={one(sp.q).slice(0, 50)}
              initialCategory={home.categories.some((c) => c.code === category && c.count > 0) ? category : ""} />
          </div>
        </Paper>
      </main>
    </>
  );
}
