import type { ReactNode } from "react";
import BottleArt from "./BottleArt";

/** 선반 한 칸. 가진 병과 아직 없는 흐린 병이 같은 자리에 놓인다. */
export type ShelfItem = { key: string; name: string; category: string; ghost: boolean; gain?: string; pressed: boolean; onClick: () => void };
/** 휴대폰은 다섯 칸씩 두 줄, 넓은 화면은 열 칸 한 줄이다. */
export const SLOTS = 10;
const EDGE = "block h-[46px] w-full border-t-[3px] border-[#75492c] bg-[#4a2e1c] px-0.5 pt-1 text-center text-xs leading-[1.35]";

export function Shelf({ items }: { items: ShelfItem[] }) {
  const empty = (SLOTS - items.length % SLOTS) % SLOTS;
  return (
    <ul aria-label="내 선반" className="grid grid-cols-5 items-end gap-y-4 sm:grid-cols-10">
      {items.map(i => <li key={i.key}>
        <button type="button" data-owned={!i.ghost || undefined} aria-label={i.ghost ? `${i.name} 있어요` : i.name} aria-pressed={i.pressed} onClick={i.onClick}
          className="group flex w-full flex-col items-center outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffb247]">
          <span className={`transition-transform motion-reduce:transition-none ${i.pressed ? "-translate-y-2" : "[@media(hover:hover)]:group-hover:-translate-y-1"}`}><BottleArt name={i.name} category={i.category} ghost={i.ghost} /></span>
          <span className={`${EDGE} ${i.ghost ? "text-[#d0b896]" : "text-[#f3eadb]"}`}>
            <span className={`break-keep [overflow-wrap:anywhere] ${i.gain ? "line-clamp-1" : "line-clamp-2"}`}>{i.name}</span>
            {i.gain ? <span className="block text-[#ffb247]">{i.gain}</span> : null}
          </span>
        </button></li>)}
      {Array.from({ length: empty }, (_, n) => <li key={n} aria-hidden="true"><span className={EDGE} /></li>)}
    </ul>
  );
}

/** 주문서처럼 체크하는 한 줄. */
export function Check({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange: () => void }) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] ${checked ? "font-bold" : ""}`}>
      <input type="checkbox" aria-label={label} checked={checked} onChange={onChange} className="h-[18px] w-[18px] shrink-0 accent-[#ffb247] [color-scheme:dark]" />
      <span>{label}{hint}</span>
    </label>
  );
}
