"use client";
import { useState } from "react";
import { optionsFor, SECTIONS, type BarOption } from "@/lib/homebar/homebar";

const CHIP = "min-h-11 rounded-sm border px-3 text-[13px] transition motion-safe:active:scale-95";
const chip = (on: boolean) => `${CHIP} ${on ? "border-[#2d2017] bg-[#4a3728]/10 font-bold" : "border-[#4a3728]/30"}`;

export default function IngredientPicker({ all, owned, onToggle }: { all: BarOption[]; owned: number[]; onToggle: (id: number) => void }) {
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const options = optionsFor(all, section, query);
  const count = (categories: string[]) => all.filter(i => categories.includes(i.category) && owned.includes(i.id)).length;

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-bold">재료 찾기
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} maxLength={40} placeholder="예: 라임"
          className="min-h-11 rounded-sm border border-[#4a3728]/40 bg-white/60 px-3 text-base font-normal" />
      </label>
      {!query.trim() && <div role="group" aria-label="재료 종류" className="flex flex-wrap gap-x-4 border-b border-[#4a3728]/30">{SECTIONS.map((s, i) =>
        <button key={s.title} type="button" aria-pressed={section === i} onClick={() => setSection(i)}
          className={`min-h-11 text-sm ${section === i ? "border-b-2 border-[#2d2017] font-bold" : "text-stone-700"}`}>{s.title}{count(s.categories) > 0 && ` ${count(s.categories)}`}</button>)}</div>}
      <div role="group" aria-label={query.trim() ? "찾은 재료" : SECTIONS[section].title} className="flex flex-wrap gap-2">{options.map(i =>
        <button key={i.id} type="button" aria-pressed={owned.includes(i.id)} onClick={() => onToggle(i.id)} className={chip(owned.includes(i.id))}>
          {owned.includes(i.id) ? "✓ " : ""}{i.name}</button>)}</div>
      {!options.length && <p role="status" className="text-sm">{query.trim() ? "그 이름의 재료가 없어요. 종류 이름으로 찾아보세요(예: 위스키, 진)." : "이 종류의 재료가 아직 없어요."}</p>}
    </div>
  );
}
