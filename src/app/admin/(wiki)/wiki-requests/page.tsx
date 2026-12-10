"use client";

import Link from "next/link";
import { useState } from "react";
import { wikiAdminApi, type RequestFilter, type RequestItem } from "@/api/wikiAdminApi";
import { day } from "@/lib/wiki/format";
import { requestLabel } from "@/lib/wiki/requests";
import { AdminWikiPage, FilterTabs, useOperatorLoad } from "../_wiki/shell";

const FILTERS = [["open", "새 요청"], ["toApply", "반영 대기"], ["done", "처리 완료"], ["all", "전체"]] as const;
const EMPTY: Record<RequestFilter, string> = { open: "새로 들어온 요청이 없어요.", toApply: "반영을 기다리는 요청이 없어요.", done: "처리 완료한 요청이 없어요.", all: "아직 요청이 없어요." };

/** Design F-7 요청 목록: 새 요청 | 반영 대기 | 처리 완료 | 전체, labels as the requester sees them. */
export default function AdminWikiRequestsPage() {
  const [status, setStatus] = useState<RequestFilter>("open");
  const [more, setMore] = useState<{ items: RequestItem[]; cursor: string | null; busy: boolean; failed?: boolean }>({ items: [], cursor: null, busy: false });
  const { data, state } = useOperatorLoad(async () => {
    const l = await wikiAdminApi.requests(status);
    setMore({ items: [], cursor: l.nextCursor, busy: false });
    return l;
  }, [status]);
  const rows = data ? [...data.items, ...more.items] : [];
  return (
    <AdminWikiPage active="wikiRequests" state={state}>
      <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">위키 수정 요청</h1>
      <div className="mt-4"><FilterTabs label="처리 상태" value={status} options={FILTERS} onChange={setStatus} /></div>
      {status === "toApply" && <p className="mt-3 rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">수락했지만 아직 문서에 반영하지 않은 요청이에요. 문서를 공개할 때 ‘반영 대기 요청’에서 체크하면 처리 완료로 옮겨져요.</p>}
      <ul className="mt-3">
        {rows.map((r) => (
          <li key={r.id} className="border-b border-[#3e2a1e]/15 py-2 last:border-0">
            <Link href={`/admin/wiki-requests/${r.id}`} className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 rounded px-1 hover:bg-[#3e2a1e]/5">
              <span className="text-sm text-[#5c4a39]">#{r.id}</span>
              <span className="font-semibold text-[#3e2a1e] underline underline-offset-4">{r.article.titleKo}</span>
              <span className="wk-chip">{requestLabel(r.status, r.appliedRevisionNo)}</span>
              {r.changedSinceRequest && <span className="wk-chip">요청 뒤 문서 바뀜</span>}
              <span className="basis-full text-[15px] text-[#4a3a2e] sm:basis-auto">{r.problem}</span>
              <span className="ml-auto text-xs text-[#5c4a39]">접수 {day(r.createdAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!rows.length && <p className="mt-4 text-sm text-[#5c4a39]">{EMPTY[status]}</p>}
      {more.cursor && (
        <button type="button" disabled={more.busy} className="mt-3 min-h-11 rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e]" onClick={() => {
          setMore((m) => ({ ...m, busy: true, failed: false }));
          wikiAdminApi.requests(status, more.cursor ?? undefined).then((l) => setMore((m) => ({ items: [...m.items, ...l.items], cursor: l.nextCursor, busy: false })))
            .catch(() => setMore((m) => ({ ...m, busy: false, failed: true })));
        }}>{more.busy ? "불러오는 중…" : "더 보기"}</button>
      )}
      {more.failed && <p role="alert" className="mt-2 text-sm text-[#9a3b1f]">더 불러오지 못했어요. 다시 눌러 주세요.</p>}
    </AdminWikiPage>
  );
}
