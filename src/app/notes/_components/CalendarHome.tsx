"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, GlassWater, Martini, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { describeEntryError, tastingEntryApi, type TastingCalendarItem } from "@/api/tastingEntryApi";
import { monthGrid, parseDay, parseMonth, seoulToday, shiftMonth } from "@/lib/notes/calendar";
import { BEVERAGE_LABELS, parseBeverage, type Beverage, type SaveFailure } from "@/lib/notes/entryDraft";
import { AllEntries } from "./AllEntries";
import { EntryRows, typeOf } from "./EntryRows";
import { EntryProblem } from "./entryActions";
import { HelpGuide } from "./HelpGuide";
import { LoginNeeded, NoteShell, useNoteUser } from "./NoteShell";
import { usePagedList } from "./usePagedList";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
// 색만으로 구분하지 않도록 모양이 다른 아이콘을 쓴다(아래 범례와 함께).
const ICONS = { WHISKY: GlassWater, COCKTAIL: Martini };
const TYPES = Object.keys(ICONS) as Beverage[];
const PERIODS = [1, 3, 15, 30] as const;
const monthDay = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const arrow = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border border-[#3e2616]/40 hover:bg-[#3e240c]/10 disabled:opacity-30";
const outline = "inline-flex min-h-11 items-center justify-center rounded-sm border border-[#3e2616] px-2 font-serif text-sm tracking-wider hover:bg-[#3e240c]/10";
const chip = (on: boolean) => `min-h-11 rounded-sm border px-3 font-serif text-sm tracking-wider ${on ? "border-[#3e2616] bg-[#3e2616] text-[#fdfbf7]" : "border-[#3e2616]/40 bg-white/40 hover:bg-[#3e240c]/10"}`;
type View = "all" | "undated" | "wish";
const VIEWS: { key: View; label: string }[] = [{ key: "all", label: "전체 기록" }, { key: "undated", label: "날짜 없는 기록" }, { key: "wish", label: "마실 목록" }];
const DEFAULTS = { type: null, view: "all" as View, days: null as number | null, order: "desc" as "asc" | "desc" };
type Patch = Partial<Record<"month" | "day" | "days" | "order" | "type" | "view", string | null>>;

/** 한 달치(month=null이면 날짜 없는 기록)를 받는다. uid가 null이면 받지 않는다. 키가 바뀌면 이전 응답은 버린다. */
function useCalendarItems(uid: number | null, month: string | null, attempt: number) {
  const key = `${uid}:${month}:${attempt}`;
  const [state, setState] = useState<{ key: string; items?: TastingCalendarItem[]; problem?: SaveFailure }>({ key: "" });
  useEffect(() => {
    if (uid === null) return;
    let live = true;
    tastingEntryApi.calendar(month)
      .then(({ items }) => { if (live) setState({ key, items }); })
      .catch((error) => { if (live) setState({ key, problem: describeEntryError(error, "load") }); });
    return () => { live = false; };
  }, [uid, key, month]);
  return state.key === key ? state : null;
}

/** 마실 목록(아직 마시지 않고 담아 둔 것). 날짜가 없어 달력에는 오르지 않으므로 이어 받는 목록으로 따로 둔다. */
function WishList({ type }: { type: Beverage | null }) {
  const list = usePagedList(true, type ?? "ALL", (cursor) => tastingEntryApi.mine("WISH", cursor, type));
  if (list.problem) {
    return (
      <div className="mt-3 rounded-sm border border-[#a8201a]/50 bg-[#a8201a]/10 p-3">
        <EntryProblem failure={list.problem} />
        {!list.problem.needsLogin && <button type="button" onClick={() => void list.retry()} className="min-h-11 text-sm font-bold underline underline-offset-4">다시 불러오기</button>}
      </div>
    );
  }
  return (
    <section aria-label="조회한 기록">
      <EntryRows items={list.items} dated={false} />
      {list.busy && <p role="status" className="mt-4 text-sm">불러오는 중…</p>}
      {list.settled && !list.busy && list.items.length === 0 && <p className="mt-4 font-serif text-sm italic text-[#3e2616]/80">마실 목록이 비어 있어요.</p>}
      {list.next && !list.busy && <button type="button" onClick={() => void list.loadMore()} className="mt-4 min-h-12 w-full rounded-sm border border-[#3e2616] font-serif tracking-wider hover:bg-[#3e240c]/10">더 보기</button>}
    </section>
  );
}

/** 내가 쓴 기록: 왼쪽 달력(주종 통합), 오른쪽은 기준일부터 거슬러 올라가는 기간(1·3·15·30일)의 기록. */
export function CalendarHome() {
  const { uid, ready } = useNoteUser();
  const router = useRouter();
  const pathname = usePathname();
  // 달·날짜·기간·정렬·필터는 주소에 둔다. 상세에서 돌아오거나 주소를 나눠도 같은 화면이 열린다.
  const params = useSearchParams();
  const today = seoulToday();
  const month = parseMonth(params.get("month"), today);
  const picked = parseDay(params.get("day"), month);
  const day = picked && picked <= today ? picked : null;
  const asDays = Number(params.get("days"));
  const days = PERIODS.find((n) => n === asDays) ?? null; // null: 기간을 걸지 않음(모든 기록)
  const order = params.get("order") === "asc" ? "asc" : "desc";
  const type = parseBeverage(params.get("type"));
  const asView = params.get("view");
  const view: View = asView === "undated" || asView === "wish" ? asView : "all";
  const undatedView = view === "undated";
  const flat = view !== "all"; // 날짜 기준 기간이 맞지 않는 보기(날짜 없는 기록·마실 목록)
  const windowed = !flat && days !== null; // 기간을 걸면 달력 자료로 기준일부터 days일을 보여 준다
  const go = (patch: Patch) => {
    const next = new URLSearchParams(params.toString());
    for (const [name, value] of Object.entries(patch)) { if (value === null) next.delete(name); else if (value !== undefined) next.set(name, value); }
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  // 날짜를 고르면 그 하루만, 다시 누르면 기본 기간으로 돌아간다. 달을 넘기면 날짜만 풀고 기간은 둔다.
  const pickDay = (next: string | null) => go({ day: next, days: next ? "1" : null, view: null });
  const scroller = useRef<HTMLDivElement>(null);

  // 기준일(고른 날, 없으면 오늘이나 그 달 말일)부터 days일 전까지.
  const lastOfMonth = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const base = day ?? (lastOfMonth < today ? lastOfMonth : today);
  const start = addDays(base, -((days ?? 1) - 1));
  const earlierMonth = start.slice(0, 7);

  const [attempt, setAttempt] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState<{ type: Beverage | null; view: View; days: number | null; order: "asc" | "desc" }>(DEFAULTS);
  const signedIn = ready && uid !== null;
  const monthly = useCalendarItems(signedIn ? uid : null, month, attempt);
  const earlier = useCalendarItems(signedIn && windowed && earlierMonth !== month ? uid : null, earlierMonth, attempt);
  const undated = useCalendarItems(signedIn && undatedView ? uid : null, null, attempt);
  const problem = undatedView ? undated?.problem : windowed ? monthly?.problem ?? earlier?.problem : undefined;
  const items = monthly?.items;
  const on = (date: string) => items?.filter((item) => item.tastedOn === date) ?? [];

  const loaded = undatedView ? undated?.items : windowed && items && (earlierMonth === month || earlier?.items) ? [...(earlier?.items ?? []), ...items] : undefined;
  const inWindow = undatedView ? loaded : loaded?.filter((item) => item.tastedOn && item.tastedOn >= start && item.tastedOn <= base);
  const shown = inWindow
    ?.filter((item) => !type || typeOf(item) === type)
    .sort((a, b) => ((a.tastedOn ?? "").localeCompare(b.tastedOn ?? "") || a.id - b.id) * (order === "asc" ? 1 : -1));
  const activeFilters = (type ? 1 : 0) + (flat ? 1 : 0) + (windowed ? 1 : 0) + (order === "asc" ? 1 : 0);
  const summary = view === "undated" ? "날짜 없는 기록" : view === "wish" ? "마실 목록" : !windowed ? "전체 기록" : days === 1 ? monthDay(base) : `${monthDay(start)} ~ ${monthDay(base)}`;
  const newHref = `/notes/new?${new URLSearchParams({ ...(type && { type }), ...(!flat && day && { date: day }) })}`;

  const calendar = (
    <div className="text-[#3e2616]">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="이전 달" disabled={month <= "1900-01"} onClick={() => go({ month: shiftMonth(month, -1), day: null, view: null })} className={arrow}><ChevronLeft aria-hidden className="h-5 w-5" /></button>
        <h2 aria-live="polite" className="font-serif text-xl font-bold">{Number(month.slice(0, 4))}년 {Number(month.slice(5))}월</h2>
        <button type="button" aria-label="다음 달" disabled={month >= today.slice(0, 7)} onClick={() => go({ month: shiftMonth(month, 1), day: null, view: null })} className={arrow}><ChevronRight aria-hidden className="h-5 w-5" /></button>
      </div>
      {/* 좁은 화면은 종이 안쪽 여백을 조금 빌려 날짜 칸 44px을 지킨다. */}
      {/* 조회에 실패하면 빈 달력을 정상처럼 보여 주지 않는다. */}
      {monthly?.problem ? (
        <div className="mt-3 rounded-sm border border-[#a8201a]/50 bg-[#a8201a]/10 p-3">
          <EntryProblem failure={monthly.problem} />
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-11 text-sm font-bold underline underline-offset-4">다시 불러오기</button>
        </div>
      ) : <div className="-mx-1 mt-3 grid grid-cols-7 text-center lg:mx-0">
        {WEEKDAYS.map((name) => <span key={name} aria-hidden className="pb-1 text-xs text-[#3e2616]/70">{name}</span>)}
        {monthGrid(month).map((date, index) => {
          // 칸마다 오른쪽·아래 선만 긋고 첫 줄·첫 열에 위·왼쪽 선을 더해, 겹치지 않는 1px 표 모양을 만든다.
          const edge = `border-b border-r border-[#3e2616]/50 ${index < 7 ? "border-t" : ""} ${index % 7 === 0 ? "border-l" : ""}`;
          if (!date) return <span key={`blank-${index}`} className={edge} />;
          const entries = on(date);
          const count = entries.length;
          const types = TYPES.map((t) => ({ type: t, n: entries.filter((item) => typeOf(item) === t).length })).filter((t) => t.n > 0);
          const selected = date === day && !flat;
          return (
            <button key={date} type="button" disabled={date > today} aria-pressed={selected} aria-current={date === today ? "date" : undefined}
              aria-label={items ? `${monthDay(date)}, ${count ? types.map((t) => `${BEVERAGE_LABELS[t.type]} ${t.n}건`).join(", ") : "기록 없음"}` : monthDay(date)}
              onClick={() => pickDay(selected ? null : date)}
              className={`flex min-h-12 flex-col items-center justify-start pt-1 font-serif text-sm disabled:text-[#3e2616]/45 lg:min-h-16 ${edge} ${selected ? "bg-[#3e2616] text-[#fdfbf7]" : "bg-white/50 enabled:hover:bg-[#3e240c]/10"}`}>
              <span className={date === today ? "font-bold underline underline-offset-4" : ""}>{Number(date.slice(8))}</span>
              {count > 0 && (
                <span aria-hidden className="mt-0.5 flex gap-0.5">
                  {types.map(({ type: t }) => { const Icon = ICONS[t]; return <Icon key={t} className="h-3 w-3" />; })}
                </span>
              )}
              {count > 0 && <span className={`mt-0.5 text-xs font-bold ${selected ? "text-[#f0d79a]" : "text-[#a8201a]"}`}>{count}건</span>}
            </button>
          );
        })}
      </div>}
      <p className="mt-2 flex gap-4 text-xs text-[#3e2616]/70">
        {TYPES.map((t) => { const Icon = ICONS[t]; return <span key={t} className="flex items-center gap-1"><Icon aria-hidden className="h-3 w-3" />{BEVERAGE_LABELS[t]}</span>; })}
      </p>
    </div>
  );

  return (
    <NoteShell title="내가 쓴 기록" eyebrow="테이스팅 노트" back={{ href: "/notes", label: "← 테이스팅 노트", up: true }}
      leftPaper left={signedIn ? calendar : undefined} scrollRef={scroller}
      footer={signedIn && (
        <>
          <Link href={newHref} className={`${outline} mt-3 w-full`}>+ 기록하기</Link>
          <HelpGuide parentView="notes" />
        </>
      )}>
      {!ready ? <p role="status" className="mt-6 text-sm">불러오는 중…</p> : uid === null ? <LoginNeeded /> : (
        <>
          <div className="py-3 md:sticky md:top-0 md:z-10 md:bg-[#fdfbf7]">
            <button type="button" aria-expanded={filterOpen} aria-controls="note-filter" onClick={() => { setDraft({ type, view, days, order }); setFilterOpen((open) => !open); }} className={`${chip(activeFilters > 0)} inline-flex items-center gap-1`}>
              <SlidersHorizontal aria-hidden className="h-4 w-4" />필터{activeFilters > 0 && <span className="ml-0.5 rounded-full bg-[#f0d79a] px-1.5 text-xs text-[#3e2616]">{activeFilters}</span>}
            </button>
          </div>
          {filterOpen && (
            <form id="note-filter" aria-label="필터" onSubmit={(event) => {
              event.preventDefault();
              const all = draft.view === "all";
              const period = all && draft.days !== null;
              go({ type: draft.type, view: all ? null : draft.view, order: draft.order === "asc" ? "asc" : null, days: period ? String(draft.days) : null, ...(!period && { day: null }) });
              setFilterOpen(false);
            }} className="mb-3 rounded-sm border border-[#3e2616]/40 bg-white/50 p-3">
              <fieldset disabled={draft.view !== "all"} className="disabled:opacity-40">
                <legend className="font-serif text-sm font-bold">기간 <span className="font-normal text-[#3e2616]/70">(고른 날 또는 오늘부터 거슬러)</span></legend>
                <div className="mt-1 flex gap-1">
                  {([null, ...PERIODS] as const).map((n) => <button key={n ?? "ALL"} type="button" aria-pressed={draft.days === n} onClick={() => setDraft({ ...draft, days: n })} className={`${chip(draft.days === n)} flex-auto whitespace-nowrap !px-1`}>{n ? `${n}일` : "전체 기간"}</button>)}
                </div>
              </fieldset>
              <fieldset className="mt-3">
                <legend className="font-serif text-sm font-bold">정렬</legend>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {([["desc", "최신 순", ArrowDown], ["asc", "오래된 순", ArrowUp]] as const).map(([key, label, Icon]) => (
                    <button key={key} type="button" aria-pressed={draft.order === key} onClick={() => setDraft({ ...draft, order: key })} className={`${chip(draft.order === key)} inline-flex items-center gap-1`}><Icon aria-hidden className="h-4 w-4" />{label}</button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="mt-3">
                <legend className="font-serif text-sm font-bold">주종</legend>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {([null, ...TYPES] as const).map((key) => (
                    <button key={key ?? "ALL"} type="button" aria-pressed={draft.type === key} onClick={() => setDraft({ ...draft, type: key })} className={chip(draft.type === key)}>{key ? BEVERAGE_LABELS[key] : "전체"}</button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="mt-3">
                <legend className="font-serif text-sm font-bold">보기</legend>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {VIEWS.map(({ key, label }) => <button key={key} type="button" aria-pressed={draft.view === key} onClick={() => setDraft({ ...draft, view: key })} className={chip(draft.view === key)}>{label}</button>)}
                </div>
              </fieldset>
              <div className="mt-3 flex gap-2">
                <button type="submit" className={`${chip(true)} flex-1`}>조회</button>
                <button type="button" onClick={() => setDraft(DEFAULTS)} className={chip(false)}>초기화</button>
              </div>
            </form>
          )}
          <p className="pb-1 text-sm text-[#3e2616]/80">
            {summary}{type && ` · ${BEVERAGE_LABELS[type]}`}{order === "asc" && view !== "wish" && " · 오래된 순"}{view !== "wish" && (windowed || undatedView) && shown && ` · ${shown.length}건`}
          </p>
          {view === "wish" ? <WishList type={type} /> : !flat && !windowed && uid !== null ? <AllEntries uid={uid} type={type} oldestFirst={order === "asc"} scroller={scroller} /> : problem ? (
            // 조회에 실패하면 빈 목록을 정상처럼 보여 주지 않는다.
            <div className="mt-3 rounded-sm border border-[#a8201a]/50 bg-[#a8201a]/10 p-3">
              <EntryProblem failure={problem} />
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-11 text-sm font-bold underline underline-offset-4">다시 불러오기</button>
            </div>
          ) : !shown ? <p role="status" className="mt-4 text-sm">불러오는 중…</p> : (
            <section aria-label="조회한 기록">
              {shown.length ? <EntryRows items={shown} dated={windowed && (days ?? 0) > 1} />
                : <p className="mt-4 font-serif text-sm italic text-[#3e2616]/80">이 조건에 맞는 {type ? `${BEVERAGE_LABELS[type]} ` : ""}기록이 없어요.</p>}
            </section>
          )}
        </>
      )}
    </NoteShell>
  );
}
