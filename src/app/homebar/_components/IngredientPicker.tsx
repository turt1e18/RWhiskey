"use client";
import { useState } from "react";
import { MAX_BOTTLES, optionsFor, SECTIONS, STARTERS, type BarOption, type Bottle } from "@/lib/homebar/homebar";
import BottleForm from "./BottleForm";

const CHIP = "min-h-11 rounded-sm border px-3 text-[13px] transition motion-safe:active:scale-95";
const chip = (on: boolean) => `${CHIP} ${on ? "border-[#2d2017] bg-[#4a3728]/10 font-bold" : "border-[#4a3728]/30"}`;

export default function IngredientPicker({ all, owned, bottles, onToggle, onBottles }: { all: BarOption[]; owned: number[]; bottles: Bottle[]; onToggle: (id: number) => void; onBottles: (next: Bottle[]) => void }) {
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  // 처음 온 사람에게는 흔한 재료만 먼저 보여 준다.
  const [full, setFull] = useState(owned.length + bottles.length > 0);
  const options = optionsFor(all, section, query);
  const count = (categories: string[]) => all.filter(i => categories.includes(i.category) && owned.includes(i.id)).length;

  const choice = (i: BarOption) => <button key={i.id} type="button" aria-pressed={owned.includes(i.id)} onClick={() => onToggle(i.id)} className={chip(owned.includes(i.id))}>
    {owned.includes(i.id) ? "✓ " : ""}{i.name}</button>;

  return (
    <div className="flex flex-col gap-4">
      {!full && <>
        {STARTERS.map(s => <div key={s.title} role="group" aria-label={s.title}>
          <p className="text-sm font-bold">{s.title}</p>
          <div className="mt-2 flex flex-wrap gap-2">{s.names.flatMap(n => all.find(i => i.name === n) ?? []).map(choice)}</div></div>)}
        <button type="button" onClick={() => setFull(true)} className="min-h-11 self-start text-sm underline underline-offset-2">다른 재료 더 넣기</button>
      </>}
      {full && <>
      <label className="flex flex-col gap-1 text-sm font-bold">재료 찾기
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} maxLength={40} placeholder="예: 라임"
          className="min-h-11 rounded-sm border border-[#4a3728]/40 bg-white/60 px-3 text-base font-normal" />
      </label>
      {!query.trim() && <div role="group" aria-label="재료 종류" className="flex flex-wrap gap-x-4 border-b border-[#4a3728]/30">{SECTIONS.map((s, i) =>
        <button key={s.title} type="button" aria-pressed={section === i} onClick={() => setSection(i)}
          className={`min-h-11 text-sm ${section === i ? "border-b-2 border-[#2d2017] font-bold" : "text-stone-700"}`}>{s.title}{count(s.categories) > 0 && ` ${count(s.categories)}`}</button>)}</div>}
      <div role="group" aria-label={query.trim() ? "찾은 재료" : SECTIONS[section].title} className="flex flex-wrap gap-2">{options.map(choice)}</div>
      {!options.length && <p role="status" className="text-sm">{query.trim() ? "그 이름의 재료가 없어요. 술이라면 아래에서 직접 추가할 수 있어요." : "이 종류의 재료가 아직 없어요."}</p>}
      </>}
      {adding ? <BottleForm initialName={!query.trim() || options.length ? "" : query} all={all} bottles={bottles} onAdd={b => { onBottles([...bottles, b]); setQuery(""); }} onClose={() => setAdding(false)} />
        : bottles.length < MAX_BOTTLES ? <button type="button" onClick={() => setAdding(true)} className="min-h-11 self-start text-sm underline underline-offset-2">목록에 없는 술 직접 추가</button>
        : <p className="text-sm">직접 추가한 술은 {MAX_BOTTLES}개까지 저장할 수 있어요.</p>}
      {bottles.length > 0 && <section>
        <h3 className="text-sm font-bold">직접 추가한 술</h3>
        <ul>{bottles.map(b => <li key={b.name} className="flex items-center justify-between gap-3 border-b border-dashed border-[#4a3728]/20 text-sm">
          <span className="min-w-0 break-words">{b.name} <span className="text-stone-700">({all.find(i => i.id === b.ingredientId)?.name ?? "쓰는 레시피 아직 없음"})</span></span>
          <button type="button" aria-label={`${b.name} 빼기`} onClick={() => onBottles(bottles.filter(x => x !== b))} className="min-h-11 shrink-0 px-2 underline underline-offset-2">빼기</button></li>)}</ul>
      </section>}
    </div>
  );
}
