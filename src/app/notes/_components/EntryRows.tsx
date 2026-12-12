"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { TastingCalendarItem } from "@/api/tastingEntryApi";
import { BEVERAGE_LABELS, dotDate, type Beverage } from "@/lib/notes/entryDraft";

type Row = Pick<TastingCalendarItem, "id" | "tastedOn" | "whiskeyName" | "beverageType" | "rating"> & { status?: string };
export const typeOf = (item: Pick<TastingCalendarItem, "beverageType">): Beverage => item.beverageType ?? "WHISKY";

/** 내가 쓴 기록 한 줄 목록. dated면 마신 날을 앞에 붙인다. */
export function EntryRows({ items, dated }: { items: Row[]; dated: boolean }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.id} className="border-b border-dotted border-[#3e2616]/30">
          <Link href={`/notes/${item.id}`} className="flex min-h-12 items-center gap-3 px-1 py-2 hover:bg-[#3e240c]/10">
            {dated && item.tastedOn && <span className="shrink-0 font-serif text-xs text-[#3e2616]/70">{dotDate(item.tastedOn).slice(5)}</span>}
            <span className="min-w-0 flex-1 truncate font-serif text-lg">{item.whiskeyName}</span>
            {item.status === "WISH" && <span className="shrink-0 rounded-sm border border-[#3e2616]/50 px-1.5 text-xs">마실 목록</span>}
            {typeOf(item) === "COCKTAIL" && <span className="shrink-0 rounded-sm border border-[#3e2616]/50 px-1.5 text-xs">{BEVERAGE_LABELS.COCKTAIL}</span>}
            {item.rating !== null && <span className="shrink-0 text-xs text-[#3e2616]/70">{item.rating.toFixed(1)}점</span>}
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#3e2616]/60" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
