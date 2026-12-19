import { VERIFICATION_LABEL } from "@/lib/highball/match";
import { allergens, type BarRecipe } from "@/lib/homebar/homebar";

const TITLE = "border-b border-[#4a3728]/30 pb-1 font-serif text-base font-bold";

/** [substitutes]: 같은 종류의 가진 재료로 대신하는 필수 재료 이름. */
export default function RecipeCard({ recipe, substitutes = [] }: { recipe: BarRecipe; substitutes?: string[] }) {
  const marked = allergens(recipe);
  return (
    <li className="rounded-sm border border-[#4a3728]/25 bg-white/50">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-3 [&::-webkit-details-marker]:hidden">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">{recipe.nameKo} <span className="ml-1 rounded-full border border-[#4a3728]/40 px-2 py-0.5 text-[11px] font-normal">{recipe.highball ? "하이볼" : "칵테일"}</span></span>
            <span className="text-xs text-stone-700">{recipe.ingredients.filter(i => !i.optional).map(i => i.name).join(" + ")} · {recipe.abvPercent === 0 ? "무알콜" : `약 ${Math.round(recipe.abvPercent)}%`}</span>
          </span>
          <span aria-hidden="true" className="transition-transform group-open:rotate-180 motion-reduce:transition-none">▾</span>
        </summary>
        <div className="flex flex-col gap-5 border-t border-[#4a3728]/20 p-3">
          {recipe.bartenderNote && <p className="text-sm">“{recipe.bartenderNote}”</p>}
          <section>
            <h4 className={TITLE}>재료</h4>
            <ul>{recipe.ingredients.map(i => <li key={i.id} className="flex justify-between gap-3 border-b border-dashed border-[#4a3728]/20 py-2 text-sm">
              <span>{i.name}{i.optional && <span className="text-stone-600"> (선택)</span>}</span><span className="shrink-0 font-semibold tabular-nums">{i.amountText}</span></li>)}</ul>
            {substitutes.length > 0 && <p className="mt-2 text-xs text-stone-700">{substitutes.join(", ")} 자리는 가진 것 중 같은 종류로 대신해요. 맛은 조금 다를 수 있어요.</p>}
          </section>
          <section>
            <h4 className={TITLE}>만드는 법</h4>
            <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-sm">{recipe.methodSteps.map(s => <li key={s}>{s}</li>)}</ol>
          </section>
          <p className="rounded-sm border border-amber-800/40 bg-amber-100/60 p-3 text-sm"><strong>알레르기</strong> · {marked.length ? `${marked.join(", ")}. ` : ""}표시되지 않은 성분이 있을 수 있으니 제품 라벨을 꼭 확인하세요.</p>
          {recipe.verification && <p className="text-xs text-stone-700">분량 확인: {VERIFICATION_LABEL[recipe.verification]}</p>}
        </div>
      </details>
    </li>
  );
}
