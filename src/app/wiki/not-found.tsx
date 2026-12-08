import { getHome } from "@/server/wiki";
import { CategoryChips, Paper, SearchBox, SkipLink, TextLink, WikiHeader } from "@/components/wiki/WikiChrome";

export default async function WikiNotFound() {
  const home = await getHome().catch(() => null);
  const categories = (home?.categories ?? []).filter((c) => c.count > 0);
  return (
    <>
      <SkipLink />
      <WikiHeader search={false} />
      <main id="wk-main" className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div className="px-5 py-10 sm:px-10">
            <p className="text-sm text-[#5c4a39]">404</p>
            <h1 className="wk-serif mt-1 text-2xl font-bold text-[#3e2a1e]">문서를 찾을 수 없어요</h1>
            <p className="mb-5 mt-2 text-[15px] text-[#4a3a2e]">주소가 틀렸거나, 바뀌었거나, 아직 공개 전인 문서예요. 검색하거나 분야에서 찾아 보세요.</p>
            {home && <SearchBox id="wk-404-q" />}
            {categories.length > 0 && <div className="mt-6"><CategoryChips categories={categories} /></div>}
            <TextLink href={home ? "/wiki" : "/main"} className="mt-6 min-h-11 text-sm">{home ? "위키 메인으로" : "서비스 메인으로"}</TextLink>
          </div>
        </Paper>
      </main>
    </>
  );
}
