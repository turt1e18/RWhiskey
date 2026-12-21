"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { homebarApi } from "@/api/homebarApi";
import { PaperPage } from "@/components/PaperPage";
import WhiskeyLoader from "@/components/WhiskeyLoader";
import AfterScreen from "@/app/cocktail/_components/After";
import { cocktailLoadingMessages } from "@/app/cocktail/_components/cocktailLoadingMessages";
import { runRecommendation } from "@/app/cocktail/_components/runRecommendation";
import ResultBar from "@/app/highball/_components/ResultBar";
import { HOMEBAR_KEY, homeBarDraft, saveCocktailDraft, takeCocktailDraft } from "@/lib/cocktailDraft";
import { rememberPath } from "@/lib/loginRedirect";
import { DAILY_LIMIT_MESSAGE, isLoginRequiredError, recommendationErrorMessage } from "@/lib/userFacingError";
import { useAuthStore } from "@/store/authStore";
import type { CocktailDataInterface } from "@/type/CocktailDataInterface";
import { byTaste, DISLIKES, itemCount, recommendableCount, TASTES, withoutDisliked, type BarRecipe, type Bottle, type HomeBar, type Taste } from "@/lib/homebar/homebar";
import IngredientPicker from "./_components/IngredientPicker";
import RecipeCard from "./_components/RecipeCard";

const FIRST = 6;
const CHIP = "min-h-11 rounded-sm border px-3 text-[13px]";
const chip = (on: boolean) => `${CHIP} ${on ? "border-[#2d2017] bg-[#4a3728]/10 font-bold" : "border-[#4a3728]/30"}`;
type Items = { owned: number[]; bottles: Bottle[] };
const LoginAgain = () => <Link href="/login" onClick={() => rememberPath("/homebar")} className="font-semibold underline">다시 로그인</Link>;

function Cards({ recipes, more }: { recipes: BarRecipe[]; more: (left: number) => string }) {
  const [all, setAll] = useState(false);
  return <>
    <ul className="flex flex-col gap-2">{(all ? recipes : recipes.slice(0, FIRST)).map(r => <RecipeCard key={r.id} recipe={r} />)}</ul>
    {!all && recipes.length > FIRST && <button type="button" onClick={() => setAll(true)}
      className="-mt-2 min-h-11 w-full rounded-sm border border-[#4a3728]/40 text-sm font-semibold">{more(recipes.length - FIRST)}</button>}
  </>;
}

export default function HomeBarPage() {
  const { isAuthenticated } = useAuthStore();
  const [bar, setBar] = useState<HomeBar | null>(null);
  const [{ owned, bottles }, setItems] = useState<Items>({ owned: [], bottles: [] });
  const [error, setError] = useState<"failed" | "auth" | null>(null);
  const [saveError, setSaveError] = useState<"failed" | "auth" | null>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [taste, setTaste] = useState<Taste>("ANY");
  const [showAllMore, setShowAllMore] = useState(false);
  const [dislikes, setDislikes] = useState<string[]>([]);
  const [mood, setMood] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<{ message: string; auth: boolean } | null>(null);
  const [picked, setPicked] = useState<{ data: Promise<CocktailDataInterface>; shown: number[] } | null>(null);
  const latest = useRef<Items>({ owned: [], bottles: [] });
  const dirty = useRef(false);
  const busy = useRef(false);

  const load = useCallback(() => {
    setError(null);
    homebarApi.get().then(r => { latest.current = { owned: r.owned, bottles: r.bottles }; setItems(latest.current); setBar(r); setPicking(!itemCount(r)); })
      .catch(e => setError(isLoginRequiredError(e) ? "auth" : "failed"));
  }, []);
  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);

  // 추천을 받다가 로그인하러 다녀온 경우 적어 둔 기분과 못 먹는 것을 되돌린다.
  useEffect(() => {
    const request = takeCocktailDraft(HOMEBAR_KEY)?.request;
    if (request) { setMood(request.currentMood); setDislikes(request.dislikes); }
  }, []);
  useEffect(() => { if (asking || picked) window.scrollTo(0, 0); }, [asking, picked]);

  // 저장은 한 번에 하나만 보내고, 그사이 바뀐 것은 마지막 상태로 이어서 보낸다. 실패해도 고른 재료는 화면에 남긴다.
  const save = async () => {
    if (busy.current) return;
    busy.current = true; setSaving(true); setSaveError(null);
    try {
      while (dirty.current) {
        dirty.current = false;
        const saved = await homebarApi.save(latest.current.owned, latest.current.bottles);
        if (!dirty.current) setBar(saved);
      }
    } catch (e) {
      dirty.current = true;
      setSaveError(isLoginRequiredError(e) ? "auth" : "failed");
    } finally { busy.current = false; setSaving(false); }
  };
  const change = (next: Partial<Items>) => {
    latest.current = { ...latest.current, ...next };
    dirty.current = true;
    setItems(latest.current);
    void save();
  };
  const toggle = (id: number) => {
    const now = latest.current.owned;
    change({ owned: now.includes(id) ? now.filter(x => x !== id) : [...now, id] });
  };

  const safe = bar && withoutDisliked(bar, dislikes);
  const makeable = byTaste(safe?.ready ?? [], taste);
  const ready = makeable.filter(r => !r.swaps.length);
  const similar = makeable.filter(r => r.swaps.length);
  const oneMore = safe?.oneMore ?? [];
  const removed = (bar?.ready.length ?? 0) - makeable.length;
  const total = owned.length + bottles.length;
  const label = !total ? "재료를 고르면 만들 수 있는 잔이 여기에 나와요" : ready.length ? `지금 ${ready.length}잔 만들 수 있어요`
    : similar.length ? `비슷한 술로 ${similar.length}잔 만들 수 있어요`
    : oneMore.length ? "재료 하나만 더 있으면 만들 수 있어요"
    : dislikes.length ? "못 먹는 것을 빼면 만들 수 있는 것이 없어요" : "아직 만들 수 있는 것이 없어요. 재료를 더 골라 보세요";
  // 추천은 고를 것이 둘 이상일 때만 쓸 수 있고, 만들 수 있는 것이 무알콜뿐이면 무알콜에서 고른다.
  const alcoholic = safe ? recommendableCount(safe, false) : 0;
  const choices = alcoholic || (safe ? recommendableCount(safe, true) : 0);
  const highballs = ready.filter(r => !r.recommendable).length;
  const softs = alcoholic && safe ? recommendableCount(safe, true) : 0;
  const left = [highballs && `하이볼 ${highballs}잔`, softs && `무알콜 ${softs}잔`, similar.length && `비슷한 술로 만드는 ${similar.length}잔`].filter(Boolean).join(", ");
  const draft = homeBarDraft(!alcoholic, mood.trim(), dislikes);
  const ask = async (shown: number[]) => {
    setAsking(true); setAskError(null);
    try {
      const data = await runRecommendation(draft.request, "", shown);
      setPicked({ data: Promise.resolve(data), shown: data.cocktailId == null ? shown : [...shown, data.cocktailId] });
    } catch (e) {
      const auth = isLoginRequiredError(e);
      if (auth) saveCocktailDraft(draft, HOMEBAR_KEY);
      setAskError({ message: recommendationErrorMessage(e), auth });
    } finally { setAsking(false); }
  };
  // 다 고르면 바뀐 결과로, 고치기를 열면 재료 칸으로 옮겨 준다.
  const openPicker = (open: boolean) => {
    setPicking(open);
    requestAnimationFrame(() => {
      const target = document.getElementById(open ? "homebar-items" : "homebar-results");
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
    });
  };

  const loader = <div className="flex min-h-[60vh] items-center justify-center"><WhiskeyLoader messages={cocktailLoadingMessages} /></div>;
  if (asking || picked) return (
    <div className="min-h-screen bg-[#1a120d] py-8">
      {asking || !picked ? loader : <Suspense fallback={loader}>
        <AfterScreen dataPromise={picked.data} experienceLevel="home_bar" dislikes={dislikes} homeBarOnly editLabel="내 홈바로 돌아가기"
          onEdit={() => { setPicked(null); setAskError(null); }} onAnother={() => void ask(picked.shown)} anotherError={askError?.message} />
      </Suspense>}
    </div>
  );

  const names = bar ? [...bar.ingredients.filter(i => owned.includes(i.id)), ...bottles].map(i => i.name) : [];
  // 가진 것과 설정은 맨 위 한 상자에서 한눈에 보고, 결과는 그 아래에 둔다.
  const mine = bar && <section id="homebar-items" tabIndex={-1} aria-label="내 재료와 설정" className="scroll-mt-4 rounded-sm border border-[#4a3728]/40 bg-white/40 p-3 outline-none">
    <div className="flex items-center justify-between gap-3">
      <h2 className="font-serif text-lg font-bold">{total ? `가진 재료 ${total}개` : "집에 있는 술부터 눌러 주세요"}</h2>
      {total > 0 && <button type="button" aria-expanded={picking} onClick={() => openPicker(!picking)} className="min-h-11 shrink-0 text-sm underline underline-offset-2">{picking ? "다 골랐어요" : "재료 고치기"}</button>}
    </div>
    {!picking && <p className="text-sm text-stone-800">{names.join(", ")}</p>}
    {picking && <div className="mt-2"><IngredientPicker all={bar.ingredients} owned={owned} bottles={bottles} onToggle={toggle} onBottles={next => change({ bottles: next })} /></div>}
    {saveError && <div role="alert" className="mt-3 text-sm text-red-800">{saveError === "auth"
      ? <p>로그인이 만료돼 마지막 변경을 저장하지 못했어요. <LoginAgain /></p>
      : <p>마지막 변경을 저장하지 못했어요. 결과는 저장된 재료 기준이에요. <button type="button" onClick={() => void save()} className="min-h-11 font-semibold underline">다시 시도</button></p>}</div>}
    {total > 0 && <details className="mt-3 border-t border-[#4a3728]/25">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
        <span><strong>못 먹는 것</strong> · {dislikes.length ? `${dislikes.join(", ")} 빼는 중` : "없음"}</span>
        <span className="shrink-0 underline underline-offset-2">바꾸기</span>
      </summary>
      <div role="group" aria-label="못 먹는 것" className="flex flex-wrap gap-2">{Object.keys(DISLIKES).map(d => { const on = dislikes.includes(d); return (
        <button key={d} type="button" aria-pressed={on} onClick={() => setDislikes(on ? dislikes.filter(x => x !== d) : [...dislikes, d])} className={chip(on)}>{on ? "✕ " : ""}{d}</button>); })}</div>
      <p className="mt-2 pb-2 text-xs text-stone-700">추천과 아래 목록에서 모두 빼요. 재료에 표시된 것만 걸러지니 제품 라벨도 꼭 확인하세요.</p>
    </details>}
  </section>;
  const kind = alcoholic ? "칵테일" : "무알콜 칵테일";
  // AI 칸은 쓸 수 없을 때도 숨기지 않고 이유를 알려 준다.
  const why = choices === 1 ? `지금 재료 그대로 만들 수 있는 ${kind}이 1종뿐이라 고를 것이 없어요. 아래 결과에서 바로 보세요.`
    : `재료 그대로 만들 수 있는 칵테일이 2종 이상이면, AI가 기분에 맞춰 한 잔을 골라 줘요.${oneMore.length ? " 아래 '재료 하나만 더'에서 무엇을 더하면 되는지 볼 수 있어요." : ""}`;
  const aiCard = total > 0 && <section aria-labelledby="homebar-ai" className="flex flex-col gap-3 rounded-sm border border-[#4a3728]/40 p-3">
    <h2 id="homebar-ai" className="font-serif text-lg font-bold">오늘의 한 잔 <span className="text-sm font-normal">(AI 추천)</span></h2>
    {choices > 1 && <label className="flex flex-col gap-1 text-sm font-bold">오늘 기분은 어때요? (선택)
      <input value={mood} onChange={e => setMood(e.target.value)} maxLength={100} placeholder="예: 비 와서 좀 쉬고 싶어" className="min-h-11 w-full rounded-sm border border-[#4a3728]/40 bg-white/60 px-3 text-base font-normal" />
    </label>}
    <button type="button" disabled={saving || choices < 2} aria-describedby="homebar-ai-note" onClick={() => void ask([])} className="btn-stamp min-h-11 font-semibold disabled:opacity-50">AI에게 한 잔 골라 달라기</button>
    <p id="homebar-ai-note" className="text-xs text-stone-700">{choices > 1 ? `지금 만들 수 있는 ${kind} ${choices}종 중에서 기분에 맞춰 골라요. 추천 1회를 써요.${left ? ` ${left}은 후보에 없으니 아래 목록에서 보세요.` : ""}` : why}</p>
    {askError && <div role="alert" className="text-sm text-red-800"><p>{askError.message}</p>
      {askError.auth ? <LoginAgain /> : askError.message === DAILY_LIMIT_MESSAGE && <p>내일 다시 이용할 수 있어요. 아래 목록은 계속 볼 수 있어요.</p>}</div>}
    {choices > 1 && <Link href="/cocktail" onClick={() => saveCocktailDraft(draft)} className="inline-flex min-h-11 items-center self-start text-sm underline underline-offset-2">맛·도수까지 자세히 고르기</Link>}
  </section>;
  const readyList = ready.length > 0 && <section className="flex flex-col gap-4">
    <fieldset><legend className="text-sm font-bold">어떤 맛을 먼저 볼까요?</legend>
      <div className="mt-2 flex flex-wrap gap-2">{(Object.keys(TASTES) as Taste[]).map(t =>
        <button key={t} type="button" aria-pressed={taste === t} onClick={() => setTaste(t)} className={chip(taste === t)}>{TASTES[t]}</button>)}</div>
    </fieldset>
    <Cards recipes={ready} more={n => `${n}잔 더 보기`} />
  </section>;
  const similarList = similar.length > 0 && <section className="flex flex-col gap-4">
    <div>
      <h2 className="text-sm font-bold">비슷한 술로 만들 수 있는 {similar.length}잔</h2>
      <p className="text-xs text-stone-700">레시피에 적힌 술 대신 가진 술을 써요. 맛은 조금 다를 수 있어요.</p>
    </div>
    <Cards recipes={similar} more={n => `비슷한 레시피 ${n}개 더 보기`} />
  </section>;
  const moreList = oneMore.length > 0 && <section>
    <h2 className="text-sm font-bold">재료 하나만 더 있으면</h2>
    {(showAllMore ? oneMore : oneMore.slice(0, FIRST)).map(g => <details key={g.name} className="mt-1">
      <summary className="min-h-11 cursor-pointer py-3 text-sm">{g.name} → {g.recipes.length}잔 더</summary>
      <ul className="flex flex-col gap-2">{g.recipes.map(r => <RecipeCard key={r.id} recipe={r} />)}</ul>
    </details>)}
    {!showAllMore && oneMore.length > FIRST && <button type="button" onClick={() => setShowAllMore(true)} className="min-h-11 text-sm underline underline-offset-2">다른 재료 {oneMore.length - FIRST}가지 더 보기</button>}
  </section>;

  return (<>
    <PaperPage title="내 홈바" wide>
      {error === "auth" && <p role="alert" className="text-sm text-red-800">로그인이 만료됐어요. <LoginAgain /></p>}
      {error === "failed" && <div role="alert" className="text-sm text-red-800"><p>홈바를 불러오지 못했어요.</p>
        <button type="button" onClick={load} className="btn-stamp mt-2 font-semibold">다시 시도</button></div>}
      {!bar && !error && <p role="status" className="text-sm">불러오는 중…</p>}
      {bar && <div className="flex flex-col gap-6">
        {mine}
        {aiCard}
        <div id="homebar-results" tabIndex={-1} aria-busy={saving} className="flex scroll-mt-4 flex-col gap-6 border-t border-[#4a3728]/30 pt-4 outline-none">
          <div>
            <h2 role="status" className="font-serif text-lg font-bold">{label}</h2>
            {removed > 0 && <p className="text-sm text-stone-700">못 먹는 것이 든 {removed}잔은 뺐어요.</p>}
          </div>
          {total > 0 && <>
            {readyList}{similarList}{moreList}
            <p className="text-xs text-stone-700">얼음과 물, &lsquo;선택&rsquo; 재료는 없어도 만들 수 있는 것으로 봐요.</p>
          </>}
        </div>
      </div>}
      <p className="mt-8 border-t border-[#4a3728]/20 pt-3 text-[11px] leading-relaxed text-stone-500">과다한 음주는 건강에 해롭습니다. 임신 중 음주는 태아의 건강을 해칠 수 있습니다. 음주운전은 자신과 다른 사람의 생명을 위태롭게 할 수 있습니다.</p>
    </PaperPage>
    {bar && picking && total > 0 && <ResultBar targetId="homebar-results" label={saveError ? "저장하지 못한 변경이 있어요" : label} />}
  </>);
}
