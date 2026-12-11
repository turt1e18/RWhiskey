"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, GlassWater, Martini } from "lucide-react";
import { useEffect, useState } from "react";
import { describeEntryError, tastingEntryApi, type TastingCalendarItem } from "@/api/tastingEntryApi";
import { monthGrid, shiftMonth } from "@/lib/notes/calendar";
import { BEVERAGE_LABELS, type Beverage, type SaveFailure } from "@/lib/notes/entryDraft";
import { EntryProblem } from "./entryActions";

interface Props {
  uid: number;
  /** "YYYY-MM" */
  month: string;
  /** 고른 날 "YYYY-MM-DD" 또는 선택 없음. */
  day: string | null;
  today: string;
  onChange: (month: string, day: string | null) => void;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
// 색만으로 구분하지 않도록 모양이 다른 아이콘을 쓴다(아래 범례와 함께).
const ICONS = { WHISKY: GlassWater, COCKTAIL: Martini };
const monthDay = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
const arrow = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border border-[#3e2616]/40 hover:bg-[#3e240c]/10 disabled:opacity-30";

/** 한 달치(month=null이면 날짜 없는 기록)를 받는다. 키가 바뀌면 이전 응답은 버린다. */
function useCalendarItems(uid: number, month: string | null, attempt: number) {
  const key = `${uid}:${month}:${attempt}`;
  const [state, setState] = useState<{ key: string; items?: TastingCalendarItem[]; problem?: SaveFailure }>({ key: "" });
  useEffect(() => {
    let live = true;
    tastingEntryApi.calendar(month)
      .then(({ items }) => { if (live) setState({ key, items }); })
      .catch((error) => { if (live) setState({ key, problem: describeEntryError(error, "load") }); });
    return () => { live = false; };
  }, [key, month]);
  return state.key === key ? state : null;
}

function Rows({ items }: { items: TastingCalendarItem[] }) {
  return (
    <ul className="mt-2">
      {items.map((item) => (
        <li key={item.id} className="border-b border-dotted border-[#3e2616]/30">
          <Link href={`/notes/${item.id}`} className="flex min-h-12 items-center gap-3 px-1 py-2 hover:bg-[#3e240c]/10">
            <span className="min-w-0 flex-1 truncate font-serif text-lg">{item.whiskeyName}</span>
            {item.beverageType === "COCKTAIL" && <span className="shrink-0 rounded-sm border border-[#3e2616]/50 px-1.5 text-xs">{BEVERAGE_LABELS.COCKTAIL}</span>}
            {item.rating !== null && <span className="shrink-0 text-xs text-[#3e2616]/70">{item.rating.toFixed(1)}점</span>}
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#3e2616]/60" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TastingCalendar({ uid, month, day, today, onChange }: Props) {
  const [attempt, setAttempt] = useState(0);
  const monthly = useCalendarItems(uid, month, attempt);
  const undated = useCalendarItems(uid, null, attempt);
  const problem = monthly?.problem ?? undated?.problem;
  const items = monthly?.items;
  const on = (date: string) => items?.filter((item) => item.tastedOn === date) ?? [];

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="이전 달" disabled={month <= "1900-01"} onClick={() => onChange(shiftMonth(month, -1), null)} className={arrow}><ChevronLeft aria-hidden className="h-5 w-5" /></button>
        <h2 aria-live="polite" className="font-serif text-xl font-bold">{Number(month.slice(0, 4))}년 {Number(month.slice(5))}월</h2>
        <button type="button" aria-label="다음 달" disabled={month >= today.slice(0, 7)} onClick={() => onChange(shiftMonth(month, 1), null)} className={arrow}><ChevronRight aria-hidden className="h-5 w-5" /></button>
      </div>

      {/* 조회에 실패하면 빈 달력을 정상처럼 보여 주지 않는다. */}
      {problem ? (
        <div className="mt-3 rounded-sm border border-[#a8201a]/50 bg-[#a8201a]/10 p-3">
          <EntryProblem failure={problem} />
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-11 text-sm font-bold underline underline-offset-4">다시 불러오기</button>
        </div>
      ) : !items ? <p role="status" className="mt-4 text-sm">불러오는 중…</p> : (
        <>
          {/* 좁은 화면은 스크롤 칸의 안쪽 여백(px-1)까지만 빌린다. 더 넓히면 가림 효과에 잘린다. */}
          <div className="-mx-1 mt-3 grid grid-cols-7 text-center lg:mx-0">
            {WEEKDAYS.map((name) => <span key={name} aria-hidden className="pb-1 text-xs text-[#3e2616]/70">{name}</span>)}
            {monthGrid(month).map((date, index) => {
              // 칸마다 오른쪽·아래 선만 긋고 첫 줄·첫 열에 위·왼쪽 선을 더해, 겹치지 않는 1px 표 모양을 만든다.
              const edge = `border-b border-r border-[#3e2616]/50 ${index < 7 ? "border-t" : ""} ${index % 7 === 0 ? "border-l" : ""}`;
              if (!date) return <span key={`blank-${index}`} className={edge} />;
              const entries = on(date);
              const count = entries.length;
              const types = (Object.keys(ICONS) as Beverage[]).map((type) => ({ type, n: entries.filter((item) => (item.beverageType ?? "WHISKY") === type).length })).filter((t) => t.n > 0);
              const selected = date === day;
              return (
                <button key={date} type="button" disabled={date > today} aria-pressed={selected} aria-current={date === today ? "date" : undefined}
                  aria-label={`${monthDay(date)}, ${count ? types.map((t) => `${BEVERAGE_LABELS[t.type]} ${t.n}건`).join(", ") : "기록 없음"}`} onClick={() => onChange(month, date)}
                  className={`flex min-h-12 flex-col items-center justify-start pt-1 font-serif text-sm disabled:text-[#3e2616]/45 ${edge} ${selected ? "bg-[#3e2616] text-[#fdfbf7]" : "bg-white/50 enabled:hover:bg-[#3e240c]/10"}`}>
                  <span className={date === today ? "font-bold underline underline-offset-4" : ""}>{Number(date.slice(8))}</span>
                  {count > 0 && (
                    <span aria-hidden className="mt-0.5 flex gap-0.5">
                      {types.map(({ type }) => { const Icon = ICONS[type]; return <Icon key={type} className="h-3 w-3" />; })}
                    </span>
                  )}
                  {count > 0 && <span className={`mt-0.5 text-xs font-bold ${selected ? "text-[#f0d79a]" : "text-[#a8201a]"}`}>{count}건</span>}
                </button>
              );
            })}
          </div>
          <p className="mt-2 flex gap-4 text-xs text-[#3e2616]/70">
            {(Object.keys(ICONS) as Beverage[]).map((type) => { const Icon = ICONS[type]; return <span key={type} className="flex items-center gap-1"><Icon aria-hidden className="h-3 w-3" />{BEVERAGE_LABELS[type]}</span>; })}
          </p>

          {day && (
            <section aria-label="고른 날의 기록" className="mt-5">
              <h3 className="font-serif font-bold">{monthDay(day)}</h3>
              {on(day).length ? <Rows items={on(day)} /> : <p className="mt-2 font-serif text-sm italic text-[#3e2616]/80">이 날은 남긴 기록이 없어요.</p>}
              <Link href={`/notes/new?date=${day}`} className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-sm border border-[#3e2616] font-serif tracking-wider hover:bg-[#3e240c]/10">이 날짜로 기록</Link>
            </section>
          )}

          {undated?.items && undated.items.length > 0 && (
            <details className="mt-5 border-t border-[#3e2616]/30">
              <summary className="flex min-h-12 cursor-pointer items-center font-serif text-sm">날짜 없는 기록 {undated.items.length}건</summary>
              <Rows items={undated.items} />
            </details>
          )}
        </>
      )}
    </div>
  );
}
