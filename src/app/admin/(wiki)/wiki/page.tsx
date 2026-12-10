"use client";

import Link from "next/link";
import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { wikiAdminApi, type ArticleFilter, type ListItem } from "@/api/wikiAdminApi";
import { day } from "@/lib/wiki/format";
import { STATUS_LABEL } from "@/lib/wiki/editor";
import { AdminWikiPage, FilterTabs, useOperatorLoad } from "../_wiki/shell";

const FILTERS = [["all", "전체"], ["draft", "초안"], ["published", "공개"], ["changed", "공개+변경"], ["archived", "보관"], ["reviewDue", "재검토 필요"]] as const;

/** Design F-7 문서 목록: status/category/title filters, 50 a page, overdue review dates in red. */
export default function AdminWikiListPage() {
  return <Suspense><AdminWikiList /></Suspense>; // useSearchParams needs a Suspense boundary at build time
}

function AdminWikiList() {
  const router = useRouter();
  // ?q= comes from the operator's "이 문서 편집" link on a public article (slug).
  const initial = (useSearchParams().get("q") ?? "").trim().slice(0, 50);
  const [status, setStatus] = useState<ArticleFilter>("all");
  const [category, setCategory] = useState("");
  const [q, setQ] = useState(initial);
  const [query, setQuery] = useState(initial);
  const tried = useRef(false);
  const [more, setMore] = useState<{ items: ListItem[]; cursor: string | null; busy: boolean; failed: boolean }>({ items: [], cursor: null, busy: false, failed: false });
  const { data, state } = useOperatorLoad(async () => {
    const [list, categories] = await Promise.all([wikiAdminApi.list({ status, category, q: query }), wikiAdminApi.categories().catch(() => [])]);
    // Only the first load of the link's slug may jump to the editor (replace: back returns to the public article);
    // later searches or filter changes stay a list.
    const first = !!initial && !tried.current;
    tried.current = true;
    const hit = first ? list.items.find((r) => r.slug === initial) : undefined;
    if (hit) router.replace(`/admin/wiki/${hit.id}`);
    setMore({ items: [], cursor: list.nextCursor, busy: false, failed: false });
    return { list, categories, jumping: !!hit, missed: first && !hit };
  }, [status, category, query]);
  const rows = data ? [...data.list.items, ...more.items] : [];
  const name = (code: string) => data?.categories.find((c) => c.code === code)?.name ?? code;
  const today = day(new Date().toISOString());
  const loadMore = () => {
    if (!more.cursor) return;
    setMore((m) => ({ ...m, busy: true, failed: false }));
    wikiAdminApi.list({ status, category, q: query, cursor: more.cursor })
      .then((l) => setMore((m) => ({ items: [...m.items, ...l.items], cursor: l.nextCursor, busy: false, failed: false })))
      .catch(() => setMore((m) => ({ ...m, busy: false, failed: true })));
  };

  if (data?.jumping) return <AdminWikiPage active="wiki" state={state} wide><p role="status" className="text-sm text-[#3e2a1e]">편집기를 여는 중…</p></AdminWikiPage>;
  return (
    <AdminWikiPage active="wiki" state={state} wide>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">위키 문서</h1>
        <Link href="/admin/wiki/new" className="ml-auto inline-flex min-h-11 items-center rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">새 문서</Link>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <FilterTabs label="상태" value={status} options={FILTERS} onChange={setStatus} />
        <label className="flex items-center gap-2 whitespace-nowrap text-sm text-[#3e2a1e]">분야
          <select className="wk-field w-40" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">전체</option>
            {data?.categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <form role="search" className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
          <label htmlFor="wk-admin-q" className="sr-only">제목·주소로 찾기</label>
          <input id="wk-admin-q" type="search" className="wk-field w-48" value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목·주소로 찾기" maxLength={50} />
          <button type="submit" className="min-h-11 rounded border border-[#3e2a1e]/40 px-3 text-sm text-[#3e2a1e]">찾기</button>
        </form>
      </div>
      {data?.missed && <p role="status" className="mt-3 text-sm text-[#7a4a1d]">‘{initial}’ 주소와 정확히 같은 문서를 찾지 못했어요. 아래 결과에서 골라 주세요.</p>}
      <p className="mt-3 text-xs text-[#5c4a39] sm:hidden">← 표를 옆으로 밀면 최종 공개·재검토 기한이 보여요.</p>
      <div className="wk-table-wrap mt-4" tabIndex={0} role="region" aria-label="문서 표, 가로로 밀어 보기">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-[#3e2a1e]/25 text-[#5c4a39]">
            <tr><th scope="col" className="py-2">제목</th><th scope="col">분야</th><th scope="col">상태</th><th scope="col">최종 공개</th><th scope="col">최종 검토</th><th scope="col">재검토 기한</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const due = r.status === "PUBLISHED" ? day(r.reviewDueAt) : "";
              const late = !!due && due < today;
              return (
                <tr key={r.id} className="border-b border-[#3e2a1e]/10">
                  <th scope="row" className="py-1 font-normal">
                    <Link href={`/admin/wiki/${r.id}`} className="inline-flex min-h-11 items-center font-semibold text-[#3e2a1e] underline underline-offset-4">{r.titleKo}</Link>
                    <span className="ml-2 wk-chip sm:hidden">{STATUS_LABEL(r)}</span>
                    <span className="block font-mono text-xs text-[#5c4a39] sm:ml-2 sm:inline">{r.slug}</span>
                  </th>
                  <td>{name(r.categoryCode)}</td>
                  <td><span className="wk-chip">{STATUS_LABEL(r)}</span></td>
                  <td>{day(r.publishedAt) || "—"}</td>
                  <td>{day(r.reviewedAt) || "—"}</td>
                  <td className={late ? "font-semibold text-[#9a3b1f]" : ""}>{r.status !== "PUBLISHED" ? "—" : !due ? "검토일 없음" : late ? `${due} 지남` : due}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="py-6 text-center text-sm text-[#5c4a39]">{query ? `‘${query}’에 맞는 문서가 없어요.` : "이 상태의 문서가 없어요."}</p>}
      </div>
      {more.cursor && <button type="button" onClick={loadMore} disabled={more.busy} className="mt-3 min-h-11 rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e]">{more.busy ? "불러오는 중…" : "더 보기"}</button>}
      {more.failed && <p role="alert" className="mt-2 text-sm text-[#9a3b1f]">더 불러오지 못했어요. 다시 눌러 주세요.</p>}
      <p className="mt-3 text-xs text-[#5c4a39]">재검토 기한 = 최종 검토일 + 1년. 기한이 지나거나 검토일이 없는 공개 문서는 ‘재검토 필요’에 모여요.</p>
    </AdminWikiPage>
  );
}
