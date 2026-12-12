"use client";

import { useEffect, type MouseEvent, type RefObject } from "react";
import { ApiResponseError } from "@/api/apiClient";
import { tastingEntryApi } from "@/api/tastingEntryApi";
import { BEVERAGE_LABELS, type Beverage } from "@/lib/notes/entryDraft";
import { markDeparture } from "@/lib/notes/listSnapshot";
import { EntryRows } from "./EntryRows";
import { EntryProblem } from "./entryActions";
import { usePagedList } from "./usePagedList";

// shortcut: 오래된 순은 서버에 정렬이 없어 모든 쪽을 받아 뒤집는다(최대 25쪽·500건). 기록이 그보다 많아지면 서버 정렬을 둔다.
const OLDEST_FIRST_CAP = 500;

/** 아무 필터도 없을 때의 목록: 모든 기록(마신 것·마실 것·날짜 없는 것)을 최신 순으로 이어 받는다. 상세에서 돌아오면 목록과 스크롤을 되살린다. */
export function AllEntries({ uid, type, oldestFirst, scroller }: { uid: number; type: Beverage | null; oldestFirst: boolean; scroller: RefObject<HTMLDivElement | null> }) {
  const snapshotKey = `entries:${uid}:${type ?? "ALL"}:${oldestFirst ? "ASC" : "DESC"}`;
  const list = usePagedList(true, `${type ?? "ALL"}:${oldestFirst}`, (cursor) => tastingEntryApi.mine(null, cursor, type), snapshotKey);
  const { setItems, departure, next, busy, loadMore, items } = list;

  // 오래된 순: 끝까지 받을 때까지 이어서 받는다.
  useEffect(() => {
    if (oldestFirst && next && !busy && !list.problem && items.length < OLDEST_FIRST_CAP) void loadMore();
  }, [oldestFirst, next, busy, list.problem, items.length, loadMore]);

  // 상세로 나갈 때 어느 글을 열었는지와 스크롤 위치를 남긴다.
  const rememberDeparture = (event: MouseEvent<HTMLElement>) => {
    const id = Number((event.target as HTMLElement).closest("a")?.getAttribute("href")?.match(/^\/notes\/(\d+)$/)?.[1]);
    if (id) markDeparture(window.sessionStorage, `${snapshotKey}:out`, { id, panel: scroller.current?.scrollTop ?? 0, win: window.scrollY });
  };

  // 되살린 뒤: 스크롤을 돌려 놓고, 열었던 글만 다시 받는다(상세에서 고치거나 지웠을 수 있다). 사라졌거나 조건에 안 맞으면 뺀다.
  useEffect(() => {
    if (!departure) return;
    const frame = requestAnimationFrame(() => { scroller.current?.scrollTo({ top: departure.panel }); window.scrollTo({ top: departure.win }); });
    let live = true;
    const drop = () => { if (live) setItems((current) => current.filter((item) => item.id !== departure.id)); };
    tastingEntryApi.get(departure.id).then((entry) => {
      if (!live) return;
      if (type && (entry.beverageType ?? "WHISKY") !== type) drop(); else setItems((current) => current.map((item) => item.id === departure.id ? entry : item));
    }).catch((error) => { if (error instanceof ApiResponseError && error.status === 404) drop(); });
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [departure, setItems, type, scroller]);

  const loadingAll = oldestFirst && Boolean(next) && !list.problem;
  const shown = oldestFirst ? [...items].reverse() : items;
  return (
    <section aria-label="조회한 기록">
      {list.problem && (
        <div className="mt-2 rounded-sm border border-[#a8201a]/50 bg-[#a8201a]/10 p-3">
          <EntryProblem failure={list.problem} />
          {!list.problem.needsLogin && <button type="button" onClick={() => void list.retry()} className="min-h-11 text-sm font-bold underline underline-offset-4">다시 불러오기</button>}
        </div>
      )}
      {loadingAll ? <p role="status" className="mt-4 text-sm">모든 기록을 불러오는 중… {items.length}건</p> : <div onClickCapture={rememberDeparture}><EntryRows items={shown.map((entry) => ({ ...entry, tastedOn: entry.tastedOn }))} dated /></div>}
      {list.busy && !loadingAll && <p role="status" className="mt-4 text-sm">불러오는 중…</p>}
      {list.settled && !list.busy && !list.problem && items.length === 0 && (
        <p className="mt-6 font-serif text-sm italic leading-6 text-[#3e2616]/80">{type ? `아직 남긴 ${BEVERAGE_LABELS[type]} 기록이 없어요.` : "아직 남긴 기록이 없어요. 오늘 마신 한 잔부터 적어 보세요."}</p>
      )}
      {!oldestFirst && list.next && !list.busy && <button type="button" onClick={() => void list.loadMore()} className="mt-4 min-h-12 w-full rounded-sm border border-[#3e2616] font-serif tracking-wider hover:bg-[#3e240c]/10">더 보기</button>}
    </section>
  );
}
