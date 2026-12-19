"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { homebarApi } from "@/api/homebarApi";
import { PaperPage } from "@/components/PaperPage";
import ResultBar from "@/app/highball/_components/ResultBar";
import { rememberPath } from "@/lib/loginRedirect";
import { isLoginRequiredError } from "@/lib/userFacingError";
import { useAuthStore } from "@/store/authStore";
import { byTaste, TASTES, type BarRecipe, type HomeBar, type Taste } from "@/lib/homebar/homebar";
import IngredientPicker from "./_components/IngredientPicker";
import RecipeCard from "./_components/RecipeCard";

const FIRST = 6;
const LoginAgain = () => <Link href="/login" onClick={() => rememberPath("/homebar")} className="font-semibold underline">다시 로그인</Link>;

export default function HomeBarPage() {
  const { isAuthenticated } = useAuthStore();
  const [bar, setBar] = useState<HomeBar | null>(null);
  const [owned, setOwned] = useState<number[]>([]);
  const [error, setError] = useState<"failed" | "auth" | null>(null);
  const [saveError, setSaveError] = useState<"failed" | "auth" | null>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [taste, setTaste] = useState<Taste>("ANY");
  const [showAll, setShowAll] = useState(false);
  const [showAllMore, setShowAllMore] = useState(false);
  const latest = useRef<number[]>([]);
  const dirty = useRef(false);
  const busy = useRef(false);

  const load = useCallback(() => {
    setError(null);
    homebarApi.get().then(r => { latest.current = r.owned; setOwned(r.owned); setBar(r); setPicking(!r.owned.length); })
      .catch(e => setError(isLoginRequiredError(e) ? "auth" : "failed"));
  }, []);
  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  // 저장은 한 번에 하나만 보내고, 그사이 바뀐 것은 마지막 상태로 이어서 보낸다. 실패해도 고른 재료는 화면에 남긴다.
  const save = async () => {
    if (busy.current) return;
    busy.current = true; setSaving(true); setSaveError(null);
    try {
      while (dirty.current) {
        dirty.current = false;
        const saved = await homebarApi.save(latest.current);
        if (!dirty.current) setBar(saved);
      }
    } catch (e) {
      dirty.current = true;
      setSaveError(isLoginRequiredError(e) ? "auth" : "failed");
    } finally { busy.current = false; setSaving(false); }
  };
  const toggle = (id: number) => {
    latest.current = latest.current.includes(id) ? latest.current.filter(x => x !== id) : [...latest.current, id];
    dirty.current = true;
    setOwned(latest.current);
    void save();
  };

  const ready = byTaste(bar?.ready ?? [], taste);
  const label = !owned.length ? "가진 재료를 골라 주세요" : ready.length ? `지금 ${ready.length}잔 만들 수 있어요`
    : bar?.oneMore.length ? "재료 하나만 더 있으면 만들 수 있어요" : "아직 만들 수 있는 것이 없어요. 재료를 더 골라 보세요";
  const savedOwned = new Set(bar?.owned);
  const substitutes = (r: BarRecipe) => r.ingredients.filter(i => !i.optional && !savedOwned.has(i.id)).map(i => i.name);

  return (<>
    <PaperPage title="내 홈바" wide>
      {error === "auth" && <p role="alert" className="text-sm text-red-800">로그인이 만료됐어요. <LoginAgain /></p>}
      {error === "failed" && <div role="alert" className="text-sm text-red-800"><p>홈바를 불러오지 못했어요.</p>
        <button type="button" onClick={load} className="btn-stamp mt-2 font-semibold">다시 시도</button></div>}
      {!bar && !error && <p role="status" className="text-sm">불러오는 중…</p>}
      {bar && <div className="flex flex-col gap-6">
        <p className="-mt-4 text-sm">집에 있는 재료를 저장해 두면 만들 수 있는 칵테일을 찾아 드려요.</p>
        <section>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-lg font-bold">가진 재료 {owned.length}개</h2>
            <button type="button" aria-expanded={picking} aria-controls="homebar-picker" onClick={() => setPicking(v => !v)} className="min-h-11 text-sm underline underline-offset-2">{picking ? "접기" : "재료 고치기"}</button>
          </div>
          {!picking && owned.length > 0 && <p className="text-sm text-stone-700">{bar.ingredients.filter(i => owned.includes(i.id)).map(i => i.name).join(", ")}</p>}
          {picking && <div id="homebar-picker" className="mt-2"><IngredientPicker all={bar.ingredients} owned={owned} onToggle={toggle} /></div>}
          {saveError && <div role="alert" className="mt-3 text-sm text-red-800">{saveError === "auth"
            ? <p>로그인이 만료돼 마지막 변경을 저장하지 못했어요. <LoginAgain /></p>
            : <p>마지막 변경을 저장하지 못했어요. 아래 결과는 저장된 재료 기준이에요. <button type="button" onClick={() => void save()} className="min-h-11 font-semibold underline">다시 시도</button></p>}</div>}
        </section>

        <div id="homebar-results" tabIndex={-1} aria-busy={saving} className="flex scroll-mt-4 flex-col gap-6 border-t border-[#4a3728]/30 pt-4 outline-none">
          <h2 role="status" className="font-serif text-lg font-bold">{label}</h2>
          {owned.length > 0 && ready.length > 0 && <>
            <fieldset><legend className="text-sm font-bold">어떤 맛을 먼저 볼까요?</legend>
              <div className="mt-2 flex flex-wrap gap-2">{(Object.keys(TASTES) as Taste[]).map(t =>
                <button key={t} type="button" aria-pressed={taste === t} onClick={() => setTaste(t)}
                  className={`min-h-11 rounded-sm border px-3 text-[13px] ${taste === t ? "border-[#2d2017] bg-[#4a3728]/10 font-bold" : "border-[#4a3728]/30"}`}>{TASTES[t]}</button>)}</div>
            </fieldset>
            <ul className="flex flex-col gap-2">{(showAll ? ready : ready.slice(0, FIRST)).map(r => <RecipeCard key={r.id} recipe={r} substitutes={substitutes(r)} />)}</ul>
            {!showAll && ready.length > FIRST && <button type="button" onClick={() => setShowAll(true)}
              className="-mt-4 min-h-11 w-full rounded-sm border border-[#4a3728]/40 text-sm font-semibold">{ready.length - FIRST}잔 더 보기</button>}
            {ready.some(r => r.recommendable) && <Link href="/cocktail" className="inline-flex min-h-11 items-center self-start text-sm underline underline-offset-2">고르기 어려우면 칵테일 추천받기 →</Link>}
          </>}
          {owned.length > 0 && bar.oneMore.length > 0 && <section>
            <h2 className="text-sm font-bold">재료 하나만 더 있으면</h2>
            {(showAllMore ? bar.oneMore : bar.oneMore.slice(0, FIRST)).map(g => <details key={g.name} className="mt-1">
              <summary className="min-h-11 cursor-pointer py-3 text-sm">{g.name} → {g.recipes.length}잔 더</summary>
              <ul className="flex flex-col gap-2">{g.recipes.map(r => <RecipeCard key={r.id} recipe={r} />)}</ul>
            </details>)}
            {!showAllMore && bar.oneMore.length > FIRST && <button type="button" onClick={() => setShowAllMore(true)} className="min-h-11 text-sm underline underline-offset-2">다른 재료 {bar.oneMore.length - FIRST}가지 더 보기</button>}
          </section>}
          {owned.length > 0 && <p className="text-xs text-stone-700">얼음과 물, &lsquo;선택&rsquo; 재료는 없어도 만들 수 있는 것으로 봐요.</p>}
        </div>
      </div>}
      <p className="mt-8 border-t border-[#4a3728]/20 pt-3 text-[11px] leading-relaxed text-stone-500">과다한 음주는 건강에 해롭습니다. 임신 중 음주는 태아의 건강을 해칠 수 있습니다. 음주운전은 자신과 다른 사람의 생명을 위태롭게 할 수 있습니다.</p>
    </PaperPage>
    {bar && picking && owned.length > 0 && <ResultBar targetId="homebar-results" label={saveError ? "저장하지 못한 변경이 있어요" : label} />}
  </>);
}
