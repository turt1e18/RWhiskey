"use client";
import { useState } from "react";
import { BRANDS, MAX_BOTTLES, optionsFor, SECTIONS, type BarOption, type Bottle } from "@/lib/homebar/homebar";
import BottleForm from "./BottleForm";
import { Check } from "./Shelf";

type Props = { all: BarOption[]; owned: number[]; bottles: Bottle[]; gain: (id: number) => number; onToggle: (id: number) => void; onBottles: (next: Bottle[]) => void };

/** 전체 재료: 검색, 분류, 술은 기본 종류를 먼저 보이고 상표는 접어 둔다. */
export default function IngredientPicker({ all, owned, bottles, gain, onToggle, onBottles }: Props) {
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const searching = query.trim().length > 0;
  const options = optionsFor(all, section, query);
  const kinds = searching ? options : options.filter(i => !BRANDS.has(i.name));
  const brands = searching ? [] : options.filter(i => BRANDS.has(i.name));
  const count = (categories: string[]) => all.filter(i => categories.includes(i.category) && owned.includes(i.id)).length;
  const list = (part: BarOption[], label: string) => <div role="group" aria-label={label} className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">{part.map(i => {
    const on = owned.includes(i.id), n = on ? 0 : gain(i.id);
    return <Check key={i.id} label={i.name} checked={on} onChange={() => onToggle(i.id)} hint={n > 0 && <span className="ml-1.5 whitespace-nowrap text-[13px] text-[#ffb247]">{n}잔 더</span>} />; })}</div>;

  return (
    <div className="flex flex-col gap-3">
      <input type="search" aria-label="재료 찾기" value={query} onChange={e => setQuery(e.target.value)} maxLength={40} placeholder="이름으로 찾기"
        className="min-h-11 rounded-none border-b border-[#8d7355] bg-transparent text-base placeholder:text-[#bda98c]" />
      {!searching && <div role="group" aria-label="재료 종류" className="flex flex-wrap gap-x-5">{SECTIONS.map((s, i) => {
        const on = section === i, n = count(s.categories);
        return <button key={s.title} type="button" aria-pressed={on} onClick={() => setSection(i)}
          className={`min-h-11 text-sm ${on ? "font-bold text-[#ffb247]" : "text-[#d3c2a4]"}`}>{s.title}{n > 0 && ` ${n}`}</button>; })}</div>}
      {kinds.length > 0 && list(kinds, searching ? "찾은 재료" : SECTIONS[section].title)}
      {brands.length > 0 && <details open={brands.some(b => owned.includes(b.id)) || undefined}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm underline underline-offset-4 [&::-webkit-details-marker]:hidden">상표로 고르기 ({brands.length})</summary>
        <p className="text-[13px] text-[#bda98c]">종류만 골라도 레시피에 쓰여요.</p>
        {list(brands, `${SECTIONS[section].title} 상표`)}
      </details>}
      {!options.length && <p role="status" className="text-sm">{searching ? "그 이름의 재료가 없어요. 술이라면 아래에서 직접 적을 수 있어요." : "이 종류의 재료가 아직 없어요."}</p>}
      {adding ? <BottleForm initialName={!searching || options.length ? "" : query} all={all} bottles={bottles} onAdd={b => { onBottles([...bottles, b]); setQuery(""); }} onClose={() => setAdding(false)} />
        : bottles.length < MAX_BOTTLES ? <button type="button" onClick={() => setAdding(true)} className="min-h-11 self-start text-sm underline underline-offset-4">목록에 없는 술 직접 적기</button>
        : <p className="text-sm">직접 적은 술은 {MAX_BOTTLES}개까지 저장할 수 있어요.</p>}
    </div>
  );
}
