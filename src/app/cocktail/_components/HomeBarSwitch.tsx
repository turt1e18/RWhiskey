"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { homebarApi } from "@/api/homebarApi";
import { itemCount, recommendableCount, type HomeBar } from "@/lib/homebar/homebar";

type Props = { nonAlcoholic: boolean; checked: boolean; onChange: (on: boolean) => void; onLeave: () => void };

/** "내 홈바 재료로만 추천". 만들 수 있는 칵테일이 없으면 횟수를 쓰기 전에 막고 홈바로 안내한다. */
export default function HomeBarSwitch({ nonAlcoholic, checked, onChange, onLeave }: Props) {
  const [bar, setBar] = useState<HomeBar | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { homebarApi.get().then(setBar).catch(() => setFailed(true)); }, []);

  const count = bar && recommendableCount(bar, nonAlcoholic);
  useEffect(() => { if (count === 0 && checked) onChange(false); }, [count, checked, onChange]);

  const kind = nonAlcoholic ? "무알콜 칵테일" : "칵테일";
  const hint = failed ? "홈바를 불러오지 못했어요. 새로고침해 주세요."
    : count === null ? "홈바를 확인하는 중…"
    : !itemCount(bar!) ? "저장한 재료가 아직 없어요."
    : count ? `지금 만들 수 있는 ${kind} ${count}종 중에서 골라요. 하이볼 전용 레시피와 비슷한 술로 만드는 잔은 홈바 목록에서 볼 수 있어요.` : `저장한 재료 그대로 만들 수 있는 ${kind}이 아직 없어요.`;

  return (
    <section className="mt-4 rounded border border-[#4a3728]/30 p-3">
      <label className={`flex min-h-11 items-center gap-3 ${count ? "cursor-pointer" : "opacity-70"}`}>
        <input type="checkbox" checked={checked} disabled={!count} onChange={e => onChange(e.target.checked)} aria-describedby="homebar-only-hint" className="h-5 w-5 shrink-0 accent-[#4a3728]" />
        <span className="text-sm font-bold text-stone-800">내 홈바 재료로만 추천</span>
      </label>
      <p id="homebar-only-hint" role="status" className="text-xs text-stone-700">{hint}</p>
      <Link href="/homebar" onClick={onLeave} className="inline-flex min-h-11 items-center text-xs font-bold text-stone-800 underline underline-offset-2">{bar && itemCount(bar) ? "내 홈바 재료 고치기" : "내 홈바에 재료 넣기"}</Link>
    </section>
  );
}
