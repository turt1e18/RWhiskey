"use client";
import { useState } from "react";
import { MIXERS, matchesTaste, TASTES, type Highball, type Taste } from "@/lib/highball/match";
import HighballCard from "./HighballCard";

const FIRST = 6;
type Props = { label: string; list: Highball[]; oneMore: { group: string; recipes: Highball[] }[]; taste: Taste };

export default function HighballList({ label, list, oneMore, taste }: Props) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const card = (h: Highball, order: number, note?: string) => <HighballCard key={h.id} recipe={h} order={order} featured={note !== undefined}
    note={note} open={openId === h.id} onToggle={() => setOpenId(v => (v === h.id ? null : h.id))} />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 role="status" className="text-sm font-bold">{label}{!list.length && !oneMore.length && ". 술이나 재료를 더 골라 보세요"}</h2>
        {list.length > 0 && <ul className="mt-2 flex flex-col gap-2">{(showAll ? list : list.slice(0, FIRST)).map((h, i) =>
          card(h, i, i ? undefined : matchesTaste(h, taste) ? "먼저 보기" : `먼저 보기 · ${TASTES[taste]} 고른 맛과는 조금 달라요`))}</ul>}
        {!showAll && list.length > FIRST && <button type="button" onClick={() => setShowAll(true)}
          className="mt-2 min-h-11 w-full rounded-sm border border-[#4a3728]/40 text-sm font-semibold">{list.length - FIRST}잔 더 보기</button>}
      </div>
      {oneMore.length > 0 && <div>
        {list.length > 0 && <h2 className="text-sm font-bold">하나만 더 있으면</h2>}
        {oneMore.map((g, n) => <details key={g.group} open={(!list.length && n === 0) || undefined} className="mt-1">
          <summary className="min-h-11 cursor-pointer py-3 text-sm">{MIXERS[g.group] ?? g.group} → {g.recipes.length}가지 더</summary>
          <ul className="flex flex-col gap-2">{g.recipes.map((h, i) => card(h, i))}</ul>
        </details>)}
      </div>}
    </div>
  );
}
