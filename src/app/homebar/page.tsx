"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiResponseError } from "@/api/apiClient";
import { homebarApi } from "@/api/homebarApi";
import { PaperPage } from "@/components/PaperPage";
import WhiskeyLoader from "@/components/WhiskeyLoader";
import AfterScreen from "@/app/cocktail/_components/After";
import { cocktailLoadingMessages } from "@/app/cocktail/_components/cocktailLoadingMessages";
import { runRecommendation } from "@/app/cocktail/_components/runRecommendation";
import { HOMEBAR_KEY, homeBarDraft, saveCocktailDraft, takeCocktailDraft } from "@/lib/cocktailDraft";
import { rememberPath } from "@/lib/loginRedirect";
import { DAILY_LIMIT_MESSAGE, isLoginRequiredError, recommendationErrorMessage } from "@/lib/userFacingError";
import { useAuthStore } from "@/store/authStore";
import type { CocktailDataInterface } from "@/type/CocktailDataInterface";
import { byTaste, DISLIKES, itemCount, loadDislikes, loadPick, recommendableCount, storeDislikes, storePick, TASTES, withoutDisliked, type BarRecipe, type Bottle, type HomeBar, type Taste } from "@/lib/homebar/homebar";
import { canGoBack } from "@/lib/navHistory";
import IngredientPicker, { chip } from "./_components/IngredientPicker";
import RecipeCard from "./_components/RecipeCard";

const FIRST = 6;
type Items = { owned: number[]; bottles: Bottle[] };
type SaveError = "failed" | "auth" | "invalid" | "offline";
/** 저장 실패를 사용자가 할 수 있는 행동으로 나눈다. 400은 다시 보내도 같은 결과라 목록을 새로 받아야 한다. */
const saveErrorOf = (e: unknown): SaveError => isLoginRequiredError(e) ? "auth"
  : e instanceof ApiResponseError && e.status === 400 ? "invalid"
  : typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "failed";
/** 추천 결과는 주소가 다른 화면이라 브라우저 뒤로·앞으로가 홈바와 결과 사이를 오간다. */
const PICK_URL = "/homebar?pick";
const atPick = () => window.location.pathname === "/homebar" && new URLSearchParams(window.location.search).has("pick");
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
  const { isAuthenticated, user } = useAuthStore();
  const uid = user?.uid ?? null;
  const [bar, setBar] = useState<HomeBar | null>(null);
  const [{ owned, bottles }, setItems] = useState<Items>({ owned: [], bottles: [] });
  const [error, setError] = useState<"failed" | "auth" | null>(null);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [taste, setTaste] = useState<Taste>("ANY");
  const [showAllMore, setShowAllMore] = useState(false);
  const [dislikes, setDislikesState] = useState<string[]>([]);
  const [mood, setMood] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<{ message: string; auth: boolean } | null>(null);
  const [picked, setPicked] = useState<{ data: Promise<CocktailDataInterface>; id: number | null; dislikes: string[] } | null>(null);
  // 이번 방문에 이미 추천한 잔. 다음 추천에서 뺀다.
  const [seen, setSeen] = useState<number[]>([]);
  const [pickView, setPickView] = useState(false);
  const [undo, setUndo] = useState<{ name: string; restore: () => void } | null>(null);
  const chips = useRef<HTMLUListElement>(null);
  const latest = useRef<Items>({ owned: [], bottles: [] });
  const dirty = useRef(false);
  const busy = useRef(false);

  const load = useCallback(() => {
    setError(null);
    homebarApi.get().then(r => { latest.current = { owned: r.owned, bottles: r.bottles }; setItems(latest.current); setBar(r); setPicking(!itemCount(r)); })
      .catch(e => setError(isLoginRequiredError(e) ? "auth" : "failed"));
  }, []);
  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);
  useEffect(() => {
    if (uid == null) return;
    setDislikesState(loadDislikes(uid));
    if (!atPick()) return;
    // 결과 화면을 새로고침했거나 다른 화면에서 돌아온 경우다.
    const last = loadPick(uid);
    if (!last) { window.history.replaceState(null, "", "/homebar"); return; }
    setPicked({ data: Promise.resolve(last.data), id: last.data.cocktailId ?? null, dislikes: last.dislikes });
    setSeen(last.seen); setMood(last.mood); setPickView(true);
  }, [uid]);
  const setDislikes = (next: string[]) => { setDislikesState(next); if (uid != null) storeDislikes(uid, next); };

  // 추천을 받다가 로그인하러 다녀온 경우 적어 둔 기분과 못 먹는 것을 되돌린다.
  useEffect(() => {
    const request = takeCocktailDraft(HOMEBAR_KEY)?.request;
    if (request) { setMood(request.currentMood); setDislikesState(request.dislikes); }
  }, []);
  useEffect(() => {
    const sync = () => setPickView(atPick());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const showPick = pickView && (asking || picked != null);
  const wasPick = useRef(false);
  useEffect(() => {
    if (showPick) window.scrollTo(0, 0);
    // 결과에서 돌아오면 추천을 눌렀던 자리에서 이어 간다.
    else if (wasPick.current) requestAnimationFrame(() => { const ai = document.getElementById("homebar-ai"); ai?.focus({ preventScroll: true }); ai?.scrollIntoView({ block: "start" }); });
    wasPick.current = showPick;
  }, [showPick, asking, picked]);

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
      setSaveError(saveErrorOf(e));
    } finally { busy.current = false; setSaving(false); }
  };
  // 목록을 새로 받아 지금은 고를 수 없는 재료만 빼고, 나머지 고른 것은 다시 저장한다.
  const repair = async () => {
    setSaveError(null);
    try {
      const r = await homebarApi.get();
      const known = new Set(r.ingredients.map(i => i.id));
      latest.current = { owned: latest.current.owned.filter(id => known.has(id)),
        bottles: latest.current.bottles.map(b => b.ingredientId == null || known.has(b.ingredientId) ? b : { ...b, ingredientId: null }) };
      setItems(latest.current); setBar(r); dirty.current = true;
      await save();
    } catch (e) { setSaveError(saveErrorOf(e)); }
  };
  // 저장하지 못한 변경: 연결이 돌아오면 다시 보내고, 창을 닫기 전에 묻고, 앱 안에서 다른 화면으로 가면 마지막으로 한 번 보낸다.
  useEffect(() => {
    // 연결 직후에는 아직 요청이 실패할 수 있어 조금 뒤에 보내고, 한 번 더 확인한다.
    const online = () => { for (const ms of [800, 4000]) setTimeout(() => { if (dirty.current) void save(); }, ms); };
    const leave = (e: BeforeUnloadEvent) => { if (dirty.current || busy.current) e.preventDefault(); };
    // 다른 탭·기기에서 바꾼 것을 덮어쓰지 않도록, 이 탭으로 돌아왔을 때 저장할 것이 없으면 최신 상태를 받는다.
    const back = () => {
      if (document.visibilityState !== "visible" || dirty.current || busy.current) return;
      homebarApi.get().then(r => { if (dirty.current || busy.current) return; latest.current = { owned: r.owned, bottles: r.bottles }; setItems(latest.current); setBar(r); }).catch(() => {});
    };
    window.addEventListener("online", online); window.addEventListener("beforeunload", leave); document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("online", online); window.removeEventListener("beforeunload", leave); document.removeEventListener("visibilitychange", back);
      if (dirty.current && !busy.current) void homebarApi.save(latest.current.owned, latest.current.bottles).catch(() => {});
    };
  // save는 ref만 읽으므로 처음 한 번만 건다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const change = (next: Partial<Items>) => {
    latest.current = { ...latest.current, ...next };
    dirty.current = true;
    setItems(latest.current);
    void save();
  };
  const toggle = (id: number) => {
    setUndo(null);
    const now = latest.current.owned;
    change({ owned: now.includes(id) ? now.filter(x => x !== id) : [...now, id] });
  };
  /** 칩을 뺀 뒤 되돌릴 수 있게 하고, 키보드 초점은 그 자리의 다음 칩으로 옮긴다. */
  const focusChip = (find: (all: HTMLButtonElement[]) => HTMLButtonElement | undefined) => requestAnimationFrame(() =>
    (find([...chips.current?.querySelectorAll("button") ?? []]) ?? document.getElementById("homebar-items"))?.focus({ preventScroll: true }));
  const remove = (name: string, at: number, next: Partial<Items>, back: () => Partial<Items>) => {
    change(next);
    // 마지막 재료를 빼면 다시 고를 수 있게 재료 칸을 연다.
    if (!latest.current.owned.length && !latest.current.bottles.length) setPicking(true);
    setUndo({ name, restore: () => { change(back()); setUndo(null); focusChip(all => all.find(b => b.getAttribute("aria-label") === `${name} 빼기`)); } });
    focusChip(all => all[Math.min(at, all.length - 1)]);
  };
  const removeIngredient = (id: number, name: string, at: number) => remove(name, at, { owned: latest.current.owned.filter(x => x !== id) },
    () => ({ owned: [...latest.current.owned.filter(x => x !== id), id] }));
  const removeBottle = (bottle: Bottle, at: number) => {
    const place = latest.current.bottles.findIndex(b => b.name === bottle.name);
    remove(bottle.name, at, { bottles: latest.current.bottles.filter(b => b.name !== bottle.name) }, () => {
      const rest = latest.current.bottles.filter(b => b.name !== bottle.name);
      return { bottles: [...rest.slice(0, place), bottle, ...rest.slice(place)] };
    });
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
  const fresh = safe ? recommendableCount(safe, !alcoholic, seen) : 0;
  const highballs = ready.filter(r => !r.recommendable).length;
  const softs = alcoholic && safe ? recommendableCount(safe, true) : 0;
  const left = [highballs && `하이볼 전용 레시피 ${highballs}잔`, softs && `무알콜 ${softs}잔`, similar.length && `비슷한 술로 만드는 ${similar.length}잔`].filter(Boolean).join(", ");
  const draft = homeBarDraft(!alcoholic, mood.trim(), dislikes);
  // another: 결과 화면의 "다른 한 잔". 실패해도 보던 결과를 남긴다.
  const ask = async (another = false) => {
    if (asking) return;
    const exclude = another && picked?.id != null ? [...new Set([...seen, picked.id])] : seen;
    setAsking(true); setAskError(null);
    if (!another) { setPicked(null); storePick(null); }
    if (!atPick()) window.history.pushState(null, "", PICK_URL);
    setPickView(true);
    try {
      const data = await runRecommendation(draft.request, "", exclude);
      const next = data.cocktailId == null ? exclude : [...exclude, data.cocktailId];
      setPicked({ data: Promise.resolve(data), id: data.cocktailId ?? null, dislikes }); setSeen(next);
      if (uid != null) storePick({ uid, data, seen: next, mood, dislikes });
    } catch (e) {
      if (!another) closePick();
      const auth = isLoginRequiredError(e);
      if (auth) saveCocktailDraft(draft, HOMEBAR_KEY);
      setAskError({ message: recommendationErrorMessage(e), auth });
    } finally { setAsking(false); }
  };
  const closePick = () => {
    setPickView(false);
    if (!atPick()) return;
    if (canGoBack()) window.history.back(); else window.history.replaceState(null, "", "/homebar");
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
  if (showPick) return (
    <div className="min-h-screen bg-[#1a120d] py-8">
      {asking || !picked ? loader : <Suspense fallback={loader}>
        <AfterScreen dataPromise={picked.data} experienceLevel="home_bar" dislikes={picked.dislikes} homeBarOnly editLabel="내 홈바로 돌아가기"
          onEdit={() => { setAskError(null); closePick(); }} onAnother={() => void ask(true)} anotherError={askError?.message} />
      </Suspense>}
    </div>
  );

  const kindName = (id: number | null) => bar?.ingredients.find(i => i.id === id)?.name;
  const removeChip = "inline-flex min-h-11 items-center gap-2 rounded-full border border-[#2d2017] bg-[#2d2017] pl-4 pr-3 text-[13px] font-semibold text-[#f5efe6]";
  // 가진 것과 설정은 맨 위 한 상자에서 한눈에 보고, 결과는 그 아래에 둔다.
  const mine = bar && <section id="homebar-items" tabIndex={-1} aria-label="내 재료와 설정" className="scroll-mt-4 rounded-sm border border-[#4a3728]/40 bg-white/40 p-3 outline-none sm:p-4">
    <h2 className="font-serif text-lg font-bold">{total ? `가진 재료 ${total}개` : "집에 있는 술부터 눌러 주세요"}</h2>
    {total > 0 && <ul ref={chips} aria-label="가진 재료" className="mt-2 flex flex-wrap gap-2">
      {bar.ingredients.filter(i => owned.includes(i.id)).map((i, at) => <li key={i.id}>
        <button type="button" aria-label={`${i.name} 빼기`} onClick={() => removeIngredient(i.id, i.name, at)} className={removeChip}>{i.name}<span aria-hidden="true">✕</span></button></li>)}
      {bottles.map((b, at) => <li key={b.name}>
        <button type="button" aria-label={`${b.name} 빼기`} onClick={() => removeBottle(b, total - bottles.length + at)} className={removeChip}>
          {b.name}<span className="font-normal opacity-80">({kindName(b.ingredientId) ?? "레시피 없음"})</span><span aria-hidden="true">✕</span></button></li>)}
    </ul>}
    {undo && <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm"><span role="status">{undo.name} 재료를 뺐어요.</span>
      <button type="button" onClick={undo.restore} className="min-h-11 px-1 font-semibold underline underline-offset-2">되돌리기</button></p>}
    {total > 0 && !picking && <button type="button" aria-expanded={false} onClick={() => openPicker(true)} className="mt-3 min-h-12 w-full rounded-sm bg-[#2d2017] text-sm font-semibold text-[#f5efe6]">+ 재료 추가</button>}
    {picking && <div className="mt-3 border-t border-[#4a3728]/25 pt-3">
      <IngredientPicker all={bar.ingredients} owned={owned} bottles={bottles} onToggle={toggle} onBottles={next => { setUndo(null); change({ bottles: next }); }} />
      {total > 0 && <div className="sticky bottom-0 -mx-3 mt-3 bg-white/95 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-2 sm:-mx-4 sm:px-4">
        <p aria-live="polite" className="mb-1 text-center text-xs text-stone-700">{saveError ? "저장하지 못한 변경이 있어요" : label}</p>
        <button type="button" aria-expanded onClick={() => openPicker(false)} className="min-h-12 w-full rounded-sm bg-[#2d2017] text-sm font-semibold text-[#f5efe6]">완료 · {total}개 골랐어요</button>
      </div>}
    </div>}
    {saveError && <div role="alert" className="mt-3 text-sm text-red-800">{saveError === "auth"
      ? <p>로그인이 만료돼 마지막 변경을 저장하지 못했어요. <LoginAgain /></p>
      : saveError === "invalid" ? <p>지금은 고를 수 없는 재료가 섞여 있어 저장하지 못했어요. <button type="button" onClick={() => void repair()} className="min-h-11 font-semibold underline">목록 새로 받고 다시 저장</button></p>
      : saveError === "offline" ? <p>인터넷 연결이 끊겨 저장하지 못했어요. 연결되면 자동으로 다시 저장해요. 결과는 저장된 재료 기준이에요.</p>
      : <p>마지막 변경을 저장하지 못했어요. 결과는 저장된 재료 기준이에요. <button type="button" onClick={() => void save()} className="min-h-11 font-semibold underline">다시 시도</button></p>}</div>}
    {total > 0 && <div className="mt-4 border-t border-[#4a3728]/25 pt-3">
      <div role="group" aria-label="못 먹는 것" className="flex flex-col gap-2">
        <p className="text-sm font-bold">못 먹는 것 <span className="font-normal text-stone-700">· {dislikes.length ? `${dislikes.join(", ")} 빼는 중` : "없음"}</span></p>
        <div className="flex flex-wrap gap-2">{Object.keys(DISLIKES).map(d => { const on = dislikes.includes(d); return (
          <button key={d} type="button" aria-pressed={on} onClick={() => setDislikes(on ? dislikes.filter(x => x !== d) : [...dislikes, d])} className={chip(on)}>{on ? "✓ " : ""}{d}</button>); })}</div>
      </div>
      <p className="mt-2 text-xs text-stone-700">고르면 추천과 아래 목록에서 빼고, 이 기기에 기억해 둬요. 재료에 표시된 것만 걸러지니 제품 라벨도 꼭 확인하세요.</p>
    </div>}
  </section>;
  const kind = alcoholic ? "칵테일" : "무알콜 칵테일";
  // AI 칸은 쓸 수 없을 때도 숨기지 않고 이유를 알려 준다.
  const why = makeable.length ? `지금 ${ready.length || similar.length}잔 중 AI가 고를 수 있는 것은 ${choices}잔이에요. 2잔부터 골라 드려요.${left ? ` ${left}은 AI가 고르지 않아요.` : ""} 아래 목록에서 바로 보세요.`
    : `AI가 고를 수 있는 칵테일이 2잔 이상이면, 기분을 참고해 한 잔을 골라 줘요.${oneMore.length ? " 아래 '재료 하나만 더'에서 무엇을 더하면 되는지 볼 수 있어요." : ""}`;
  const aiCard = total > 0 && <section aria-labelledby="homebar-ai" className="flex flex-col gap-3 rounded-sm border border-[#4a3728]/40 p-3">
    <h2 id="homebar-ai" tabIndex={-1} className="scroll-mt-4 outline-none font-serif text-lg font-bold">오늘의 한 잔 <span className="text-sm font-normal">(AI 추천)</span></h2>
    {choices > 1 && <label className="flex flex-col gap-1 text-sm font-bold">오늘 기분은 어때요? (선택)
      <input value={mood} onChange={e => setMood(e.target.value)} maxLength={100} placeholder="예: 비 와서 좀 쉬고 싶어" className="min-h-11 w-full rounded-sm border border-[#4a3728]/40 bg-white/60 px-3 text-base font-normal" />
    </label>}
    <button type="button" disabled={saving || asking || choices < 2 || !fresh} aria-describedby="homebar-ai-note" onClick={() => void ask()} className="btn-stamp min-h-11 font-semibold disabled:opacity-50">{asking ? "고르는 중이에요…" : "AI에게 한 잔 골라 달라기"}</button>
    <p id="homebar-ai-note" className="text-xs text-stone-700">{choices < 2 ? why : !fresh ? `AI가 고를 수 있는 ${kind} ${choices}잔을 모두 추천해 드렸어요.`
      : `지금 ${ready.length}잔 중 ${kind} ${choices}잔에서 기분을 참고해 골라요. 추천 1회를 써요.${fresh < choices ? ` 이미 추천한 ${choices - fresh}잔은 빼고 골라요.` : ""}${left ? ` ${left}은 AI가 고르지 않으니 아래 목록에서 보세요.` : ""}`}</p>
    {choices > 1 && !fresh && <button type="button" onClick={() => setSeen([])} className="btn-stamp self-start text-sm">추천한 잔도 다시 넣기</button>}
    {picked && <button type="button" onClick={() => { window.history.pushState(null, "", PICK_URL); setPickView(true); }} className="min-h-11 self-start text-sm underline underline-offset-2">방금 추천받은 잔 다시 보기</button>}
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
  </>);
}
