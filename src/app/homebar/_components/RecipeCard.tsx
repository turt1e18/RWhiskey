import { Fragment } from "react";
import { VERIFICATION_LABEL } from "@/lib/highball/match";
import { allergens, type BarRecipe } from "@/lib/homebar/homebar";

const TITLE = "text-sm font-bold";

/** 메뉴 한 줄. 누르면 재료 분량과 만드는 법이 나온다. */
export default function RecipeCard({ recipe }: { recipe: BarRecipe }) {
  const marked = allergens(recipe);
  return (
    <li className="border-b border-[#3a2a1f]">
      <details>
        <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] gap-x-4 py-3 [&::-webkit-details-marker]:hidden">
          <span className="text-[17px] font-bold">{recipe.nameKo}</span>
          <span className="pt-0.5 text-sm tabular-nums text-[#bda98c]">{recipe.abvPercent === 0 ? "무알콜" : `약 ${Math.round(recipe.abvPercent)}%`}</span>
          <span className="text-[13px] text-[#bda98c]">{recipe.ingredients.filter(i => !i.optional).map((i, n) => {
            const swap = recipe.swaps.find(s => s.need === i.name);
            return <Fragment key={i.id}>{n > 0 && ", "}{swap ? <span className="text-[#f3eadb]">{swap.need} 대신 {swap.use}</span> : i.name}</Fragment>; })}</span>
        </summary>
        <div className="mb-4 flex flex-col gap-4 bg-[#241912] p-4">
          {recipe.bartenderNote && <p className="text-sm">{recipe.bartenderNote}</p>}
          <section>
            <h4 className={TITLE}>재료</h4>
            <ul>{recipe.ingredients.map(i => <li key={i.id} className="flex justify-between gap-4 py-1.5 text-sm">
              <span>{i.name}{i.optional && " (선택)"}</span><span className="shrink-0 tabular-nums">{i.amountText}</span></li>)}</ul>
            {recipe.swaps.length > 0 && <p className="mt-1 text-[13px] text-[#bda98c]">다른 술로 대신하니 맛이 레시피와 다를 수 있어요.</p>}
          </section>
          <section>
            <h4 className={TITLE}>만드는 법</h4>
            <ol className="mt-1 flex list-decimal flex-col gap-1.5 pl-5 text-sm">{recipe.methodSteps.map(s => <li key={s}>{s}</li>)}</ol>
          </section>
          <p className="text-sm"><strong className="text-[#ffb247]">알레르기</strong> {marked.length ? `${marked.join(", ")}. ` : ""}표시되지 않은 성분이 있을 수 있으니 제품 라벨을 꼭 확인하세요.</p>
          {recipe.verification && <p className="text-[13px] text-[#bda98c]">분량 확인: {VERIFICATION_LABEL[recipe.verification]}</p>}
        </div>
      </details>
    </li>
  );
}
