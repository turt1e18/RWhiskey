"use client";
import { useState } from "react";
import { BRANDS, MAX_BOTTLES, optionsFor, SECTIONS, STARTERS, type BarOption, type Bottle } from "@/lib/homebar/homebar";
import BottleForm from "./BottleForm";

const CHIP = "min-h-11 rounded-full border px-4 text-[13px] transition motion-safe:active:scale-95";
/** 고른 것은 진한 바탕으로 한눈에 구분한다. */
export const chip = (on: boolean) => `${CHIP} ${on ? "border-[#2d2017] bg-[#2d2017] font-semibold text-[#f5efe6]" : "border-[#4a3728]/40 bg-white/60 hover:border-[#2d2017]"}`;

type Props = { all: BarOption[]; owned: number[]; bottles: Bottle[]; onToggle: (id: number) => void; onBottles: (next: Bottle[]) => void };

/** 재료 추가 패널: 검색, 분류, 술은 기본 종류를 먼저 보이고 상표는 접어 둔다. */
export default function IngredientPicker({ all, owned, bottles, onToggle, onBottles }: Props) {
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  // 처음 온 사람에게는 흔한 재료만 먼저 보여 준다.
  const [full, setFull] = useState(owned.length + bottles.length > 0);
  const searching = query.trim().length > 0;
  const options = optionsFor(all, section, query);
  const kinds = searching ? options : options.filter(i => !BRANDS.has(i.name));
  const brands = searching ? [] : options.filter(i => BRANDS.has(i.name));
  const count = (categories: string[]) => all.filter(i => categories.includes(i.category) && owned.includes(i.id)).length;

  const choice = (i: BarOption) => { const on = owned.includes(i.id); return (
    <button key={i.id} type="button" aria-pressed={on} onClick={() => onToggle(i.id)} className={chip(on)}>{on ? "✓ " : ""}{i.name}</button>); };
  const chips = (list: BarOption[], label: string) => <div role="group" aria-label={label} className="flex flex-wrap gap-2">{list.map(choice)}</div>;

  return (
    <div className="flex flex-col gap-4">
      {!full ? <>
        {STARTERS.map(s => <div key={s.title}>
          <p className="mb-2 text-sm font-bold">{s.title}</p>
          {chips(s.names.flatMap(n => all.find(i => i.name === n) ?? []), s.title)}</div>)}
        <button type="button" onClick={() => setFull(true)} className="btn-stamp self-start font-semibold">다른 재료 더 찾기</button>
      </> : <>
        <label className="flex flex-col gap-1 text-sm font-bold">재료 찾기
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} maxLength={40} placeholder="예: 라임"
            className="min-h-11 rounded-sm border border-[#4a3728]/40 bg-white/70 px-3 text-base font-normal" />
        </label>
        {!searching && <div role="group" aria-label="재료 종류" className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">{SECTIONS.map((s, i) => {
          const on = section === i, n = count(s.categories);
          return <button key={s.title} type="button" aria-pressed={on} onClick={() => setSection(i)}
            className={`min-h-11 rounded-sm border px-1 text-[13px] ${on ? "border-[#2d2017] bg-[#2d2017] font-semibold text-[#f5efe6]" : "border-[#4a3728]/30 bg-white/50"}`}>{s.title}{n > 0 && ` · ${n}`}</button>; })}</div>}
        {kinds.length > 0 && <div>
          {brands.length > 0 && <p className="mb-2 text-xs font-bold text-stone-700">기본 종류</p>}
          {chips(kinds, searching ? "찾은 재료" : SECTIONS[section].title)}
        </div>}
        {brands.length > 0 && <details open={brands.some(b => owned.includes(b.id)) || undefined} className="rounded-sm border border-[#4a3728]/25 px-3">
          <summary className="min-h-11 cursor-pointer py-3 text-xs font-bold text-stone-700">상표로 고르기 ({brands.length}) · 종류만 골라도 레시피에 쓰여요</summary>
          <div className="pb-3">{chips(brands, `${SECTIONS[section].title} 상표`)}</div>
        </details>}
        {!options.length && <p role="status" className="text-sm">{searching ? "그 이름의 재료가 없어요. 술이라면 아래에서 직접 추가할 수 있어요." : "이 종류의 재료가 아직 없어요."}</p>}
      </>}
      {adding ? <BottleForm initialName={!searching || options.length ? "" : query} all={all} bottles={bottles} onAdd={b => { onBottles([...bottles, b]); setQuery(""); }} onClose={() => setAdding(false)} />
        : bottles.length < MAX_BOTTLES ? <button type="button" onClick={() => setAdding(true)} className="btn-stamp self-start">+ 목록에 없는 술 직접 추가</button>
        : <p className="text-sm">직접 추가한 술은 {MAX_BOTTLES}개까지 저장할 수 있어요.</p>}
    </div>
  );
}
