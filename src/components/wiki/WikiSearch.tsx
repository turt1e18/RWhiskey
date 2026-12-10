"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { WikiCategory, WikiSummary } from "@/server/wiki";
import { ArticleRow, CategoryChips, TextLink } from "./WikiChrome";

type Hit = WikiSummary & { matchedIn: "TITLE" | "ALIAS" | "SUMMARY" | "BODY"; matchedAlias?: string | null };
type State = { kind: "idle" } | { kind: "loading" } | { kind: "done"; key: string; items: Hit[]; total: number } | { kind: "error"; message: string; limited?: boolean };

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "";
const HINT: Record<Hit["matchedIn"], (h: Hit) => string | undefined> = {
  TITLE: () => undefined,
  ALIAS: (h) => (h.matchedAlias ? `다른 표기 "${h.matchedAlias}"(으)로 찾음` : undefined),
  SUMMARY: () => "요약에서 찾음",
  BODY: () => "본문에서 찾음",
};
const length = (q: string) => [...q.replace(/[\s\p{P}\p{S}]/gu, "")].length;

/** Design F-4: the query and category live in the URL; requests wait until typing pauses (the BE allows 30 a minute). */
export default function WikiSearch({ categories, initialQuery, initialCategory }: { categories: WikiCategory[]; initialQuery: string; initialCategory: string }) {
  // Read from the live URL first: going back restores this page from the router cache with the server's first props.
  const sp = useSearchParams();
  const [q, setQ] = useState(() => (sp.get("q") ?? initialQuery).slice(0, 50));
  const [category, setCategory] = useState(() => { const c = sp.get("category") ?? initialCategory; return categories.some((x) => x.code === c) ? c : ""; });
  const [state, setState] = useState<State>({ kind: "idle" });
  const [attempt, setAttempt] = useState(0);
  const query = q.trim();
  const categoryName = categories.find((c) => c.code === category)?.name;
  const key = `${category}:${query}`; // results belong to the query that asked for them
  const fresh = state.kind === "done" && state.key === key;

  useEffect(() => {
    const u = new URL(window.location.href);
    if (query) u.searchParams.set("q", query); else u.searchParams.delete("q");
    if (category) u.searchParams.set("category", category); else u.searchParams.delete("category");
    window.history.replaceState(null, "", u); // null (not Next's own state) lets the router record the new URL for back/forward
    document.title = `${query ? `"${query}" 검색` : "위키 검색"} | 데일리 바텐더`;
    if (!length(query)) { setState({ kind: "idle" }); return; }
    setState((s) => (s.kind === "done" ? s : { kind: "loading" }));
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const p = new URLSearchParams({ q: query, limit: "20" });
        if (category) p.set("category", category);
        const res = await fetch(`${BASE}/api/wiki/search?${p}`, { signal: ctrl.signal });
        if (res.ok) { const body = await res.json(); setState({ kind: "done", key, items: body.items, total: body.total }); return; }
        setState(res.status === 429 ? { kind: "error", limited: true, message: "검색이 잠시 많았어요. 1분쯤 뒤 다시 찾아 주세요. 그동안 분야별 목록에서 볼 수 있어요." }
          : { kind: "error", message: res.status === 503 ? "위키를 잠시 점검하고 있어요. 잠시 뒤 다시 찾아 주세요. 그동안 위스키·칵테일 추천은 그대로 쓸 수 있어요."
            : "검색하지 못했어요. 잠시 뒤 다시 시도해 주세요." });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState({ kind: "error", message: "연결이 불안정해 검색하지 못했어요. 다시 시도해 주세요." });
      }
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [query, category, attempt, key]);

  const status = !query ? "검색어를 입력해 주세요"
    : fresh && state.kind === "done" ? `"${query}" 검색 결과 ${state.total}건` : state.kind === "error" ? "검색하지 못했어요" : "찾는 중…";

  return (
    <>
      <form role="search" className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); setAttempt((n) => n + 1); }}>
        <label htmlFor="wk-q" className="sr-only">검색어</label>
        <div className="relative flex-1">
          <input id="wk-q" type="search" className="wk-field pr-11 [&::-webkit-search-cancel-button]:hidden" value={q} maxLength={50} autoComplete="off"
            placeholder="싱글몰트, 피트, 셰리 캐스크…" onChange={(e) => setQ(e.target.value)} />
          {q && <button type="button" aria-label="검색어 지우기" onClick={() => { setQ(""); document.getElementById("wk-q")?.focus(); }} className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-[#5c4a39]">×</button>}
        </div>
        <label htmlFor="wk-cat" className="sr-only">분야</label>
        <select id="wk-cat" className="wk-field sm:w-40 sm:shrink-0" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">분야 전체</option>
          {categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </form>
      {/* Screen readers hear the count once the results settle (the visible line updates as it goes). */}
      <p aria-live="polite" className="sr-only">{fresh || state.kind === "error" || !query ? status : ""}</p>
      <p className="mt-5 flex flex-wrap items-center gap-x-2 text-sm text-[#4a3a2e]">
        <span aria-hidden="true">{status}</span>
        {categoryName && <span>· 분야: {categoryName} <button type="button" onClick={() => setCategory("")} className="min-h-11 text-[#7a4a1d] underline">분야 해제</button></span>}
      </p>
      {length(query) === 1 && <p className="mt-1 text-sm text-[#5c4a39]">한 글자는 제목·다른 표기가 정확히 같을 때만 찾아요. 두 글자 이상 입력하면 더 찾아 드려요.</p>}
      {state.kind === "error" && (
        <div role="alert" className="mt-4 rounded border border-[#8a3b2a]/40 bg-[#8a3b2a]/5 p-4 text-[15px] text-[#5a2418]">
          <p>{state.message}</p>
          {state.limited ? <div className="mt-3"><CategoryChips categories={categories} /></div>
            : <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-2 min-h-11 rounded border border-[#5a2418]/40 px-4 text-sm">다시 찾기</button>}
        </div>
      )}
      {state.kind === "done" && state.items.length > 0 && (
        <ul className={`mt-2 ${fresh ? "" : "opacity-50"}`} aria-busy={!fresh}>{state.items.map((h) => <ArticleRow key={h.slug} a={h} hit={HINT[h.matchedIn]?.(h)} />)}</ul>
      )}
      {fresh && state.kind === "done" && state.items.length === 0 && (
        <div className="mt-4 rounded border border-dashed border-[#3e2a1e]/30 p-5 text-[15px] text-[#3e2a1e]">
          <p className="font-semibold">찾는 문서가 아직 없어요.</p>
          <p className="mt-1 text-sm text-[#4a3a2e]">{category ? "분야를 해제하거나 " : ""}{length(query) === 1 ? "두 글자 이상으로 다시 찾아 보세요." : "철자를 확인하거나 더 짧게 검색해 보세요."} 분야별 목록에서 찾을 수도 있어요.</p>
          <div className="mt-3"><CategoryChips categories={categories} /></div>
          <p className="mt-4 text-sm text-[#4a3a2e]">찾는 술을 바로 골라 보고 싶다면 <TextLink href="/main">위스키 추천 받기 →</TextLink> · <TextLink href="/cocktail">칵테일 추천 받기 →</TextLink></p>
        </div>
      )}
    </>
  );
}
