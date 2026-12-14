"use client";
import { useState } from "react";
import { adjust, allergenLabel, canAdjust, LIQUORS, VERIFICATION_LABEL, type Highball } from "@/lib/highball/match";
import HighballReport from "./HighballReport";

const RATIOS = [{ value: 2, label: "진하게 1:2" }, { value: 3, label: "보통 1:3" }, { value: 4, label: "연하게 1:4" }] as const;

export default function HighballRecipe({ recipe }: { recipe: Highball }) {
  const [ratio, setRatio] = useState<2 | 3 | 4 | null>(null);
  const adjusted = ratio && canAdjust(recipe) ? adjust(recipe, ratio) : null;
  // 진하기를 바꾸면 탄산음료 분량만 달라진다. 조절되는 레시피의 필수 재료는 술 하나와 탄산 하나뿐이다.
  const amount = (i: Highball["ingredients"][number]) =>
    adjusted && !i.optional && !((i.pickGroup ?? "") in LIQUORS) ? `${adjusted.mixerMl}ml` : i.amountText;
  const title = "border-b border-[#4a3728]/30 pb-1 font-serif text-base font-bold";

  return (
    <div className="flex flex-col gap-5 border-t border-[#4a3728]/20 p-3">
      {canAdjust(recipe) && <div role="group" aria-label="진하기" className="grid grid-cols-3 gap-2">{RATIOS.map(r =>
        <button key={r.value} type="button" aria-pressed={ratio === r.value} onClick={() => setRatio(v => (v === r.value ? null : r.value))}
          className={`min-h-11 rounded-sm border px-1 text-xs ${ratio === r.value ? "border-[#2d2017] bg-[#4a3728]/10 font-bold" : "border-[#4a3728]/30"}`}>{r.label}</button>)}</div>}
      <section>
        <h4 className={title}>재료</h4>
        <ul>{recipe.ingredients.map(i => <li key={i.name} className="flex justify-between gap-3 border-b border-dashed border-[#4a3728]/20 py-2 text-sm">
          <span>{i.name}{i.optional && <span className="text-stone-600"> (선택)</span>}</span><span className="shrink-0 font-semibold tabular-nums">{amount(i)}</span></li>)}</ul>
      </section>
      <section>
        <h4 className={title}>만드는 법</h4>
        <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-sm">{recipe.methodSteps.map(s => <li key={s}>{s}</li>)}</ol>
      </section>
      <p className="rounded-sm border border-amber-800/40 bg-amber-100/60 p-3 text-sm"><strong>알레르기</strong> · {allergenLabel(recipe)}</p>
      <ul className="flex flex-col gap-1 text-xs text-stone-700">
        <li>{adjusted && `이 진하기의 도수는 약 ${adjusted.abvPercent}%예요. `}도수는 얼음이 녹기 전 값이고 제품에 따라 달라요.</li>
        <li>분량 확인: {VERIFICATION_LABEL[recipe.verification]}
          {recipe.sourceUrl && <> · <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">출처 보기</a></>}</li>
        {(recipe.verification === "UNCHECKED" || recipe.verification === "COMPOSITION") && <li>분량은 참고용이니 취향대로 조절하세요.</li>}
      </ul>
      <HighballReport recipeId={recipe.id} />
    </div>
  );
}
