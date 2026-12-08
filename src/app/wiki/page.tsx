import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getHome, SERVICE_NOTE } from "@/server/wiki";
import { Paper, SearchBox, TextLink, WikiHeader } from "@/components/wiki/WikiChrome";
import { OperatorHomeLinks } from "@/components/wiki/WikiArticleClient";

// Rendered per request so `next build` never calls the BE; the BE reads themselves sit in the tagged data cache (1h).
export const dynamic = "force-dynamic";

const DESCRIPTION = "위스키와 칵테일 용어를 출처와 함께 정리한 위키입니다. 싱글 몰트, 피트, 셰리 캐스크처럼 라벨과 메뉴에서 만나는 말을 찾아보세요.";

export const metadata: Metadata = {
  title: "위스키·칵테일 위키",
  description: DESCRIPTION,
  openGraph: { title: "위스키·칵테일 위키", description: DESCRIPTION, images: ["/doom.png"] },
};

export default async function WikiHomePage() {
  const home = await getHome();
  if (!home) notFound();
  const categories = home.categories.filter((c) => c.count > 0);
  return (
    <>
      <WikiHeader search={false} />
      <main id="wk-main" className="mx-auto max-w-[960px] px-4 py-8 md:px-6 md:py-12">
        <Paper>
          <section className="px-5 py-8 sm:px-10 sm:py-10">
            <h1 className="wk-serif text-2xl font-bold text-[#3e2a1e] sm:text-3xl">위스키·칵테일 위키</h1>
            <p className="mb-5 mt-2 text-[15px] text-[#4a3a2e]">위스키와 칵테일 용어를 출처와 함께 정리했습니다.</p>
            <OperatorHomeLinks />
            <SearchBox id="wk-home-q" placeholder="싱글몰트, 피트, 셰리 캐스크…" />
          </section>
          {home.beginner.length > 0 && (
            <section aria-labelledby="wk-beginner" className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 sm:px-10">
              <h2 id="wk-beginner" className="wk-serif text-lg font-bold text-[#3e2a1e]">처음이라면</h2>
              <ol className="mt-3 grid gap-2 sm:grid-cols-2">
                {home.beginner.map((a, i) => (
                  <li key={a.slug}>
                    <Link href={`/wiki/${a.slug}`} className="flex min-h-11 items-start gap-3 rounded border border-[#3e2a1e]/15 bg-white/50 p-3 hover:bg-white">
                      <span className="wk-serif w-4 shrink-0 text-xl leading-none text-[#857261]" aria-hidden="true">{i + 1}</span>
                      <span><span className="font-semibold text-[#3e2a1e]">{a.titleKo}</span><span className="mt-0.5 line-clamp-2 block text-[13px] text-[#5c4a39]">{a.summary}</span></span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {categories.length > 0 && (
            <section aria-labelledby="wk-cats" className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 sm:px-10">
              <h2 id="wk-cats" className="wk-serif text-lg font-bold text-[#3e2a1e]">분야별로 보기</h2>
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {categories.map((c) => (
                  <li key={c.code}>
                    <Link href={`/wiki/category/${c.code}`} className="flex min-h-11 items-center gap-1.5 rounded px-3 py-2 text-[15px] text-[#3e2a1e] hover:bg-[#3e2a1e]/5">
                      <span>{c.name}</span><span className="text-xs text-[#5c4a39]">· {c.count}<span className="sr-only">개 문서</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {home.recent.length > 0 && (
            <section aria-labelledby="wk-recent" className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 sm:px-10">
              <h2 id="wk-recent" className="wk-serif text-lg font-bold text-[#3e2a1e]">최근 공개</h2>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
                {home.recent.map((a) => <li key={a.slug}><TextLink href={`/wiki/${a.slug}`}>{a.titleKo}</TextLink></li>)}
              </ul>
            </section>
          )}
          <p className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 text-sm text-[#5c4a39] sm:px-10">
            {SERVICE_NOTE} <TextLink href="/main">추천 받아 보기 →</TextLink>
          </p>
        </Paper>
      </main>
    </>
  );
}
