"use client";
import { Fragment, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiResponseError } from "@/api/apiClient";
import { homebarApi } from "@/api/homebarApi";
import WhiskeyLoader from "@/components/WhiskeyLoader";
import AfterScreen from "@/app/cocktail/_components/After";
import { cocktailLoadingMessages } from "@/app/cocktail/_components/cocktailLoadingMessages";
import { runRecommendation } from "@/app/cocktail/_components/runRecommendation";
import { HOMEBAR_KEY, homeBarDraft, saveCocktailDraft, takeCocktailDraft } from "@/lib/cocktailDraft";
import { rememberPath } from "@/lib/loginRedirect";
import { DAILY_LIMIT_MESSAGE, isLoginRequiredError, recommendationErrorMessage } from "@/lib/userFacingError";
import { useAuthStore } from "@/store/authStore";
import type { CocktailDataInterface } from "@/type/CocktailDataInterface";
import { byTaste, DISLIKES, gainOf, ghosts, loadDislikes, loadPick, recommendableCount, storeDislikes, storePick, TASTES, withoutDisliked, type BarRecipe, type Bottle, type Ghost, type HomeBar, type Taste } from "@/lib/homebar/homebar";
import { canGoBack } from "@/lib/navHistory";
import IngredientPicker from "./_components/IngredientPicker";
import RecipeCard from "./_components/RecipeCard";
import { Check, Shelf, SLOTS, type ShelfItem } from "./_components/Shelf";

const FIRST = 6;
type Items = { owned: number[]; bottles: Bottle[] };
type SaveError = "failed" | "auth" | "invalid" | "offline";
/** 저장 실패를 사용자가 할 수 있는 행동으로 나눈다. 400은 다시 보내도 같은 결과라 목록을 새로 받아야 한다. */
const saveErrorOf = (e: unknown): SaveError => isLoginRequiredError(e) ? "auth"
  : e instanceof ApiResponseError && e.status === 400 ? "invalid"
  : typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "failed";
/** 처음 받을 때만 술을 앞에 모은다. 그 뒤로는 놓은 순서를 지켜 병이 움직이지 않게 한다. */
const itemsOf = (r: HomeBar): Items => {
  const liquor = new Set(r.ingredients.filter(i => i.category === "SPIRIT" || i.category === "LIQUEUR").map(i => i.id));
  return { owned: [...r.owned].sort((a, b) => Number(liquor.has(b)) - Number(liquor.has(a))), bottles: r.bottles };
};
/** 추천 결과는 주소가 다른 화면이라 브라우저 뒤로·앞으로가 홈바와 결과 사이를 오간다. */
const PICK_URL = "/homebar?pick";
const atPick = () => window.location.pathname === "/homebar" && new URLSearchParams(window.location.search).has("pick");
const LoginAgain = () => <Link href="/login" onClick={() => rememberPath("/homebar")} className="font-semibold underline">다시 로그인</Link>;

const LINK = "min-h-11 text-sm underline underline-offset-4";
const NOTE = "text-[13px] text-[#bda98c]";
/** 채운 버튼은 화면에서 지금 할 일 하나에만 쓴다. */
const FILLED = "min-h-12 w-full bg-[#f3eadb] text-[15px] font-bold text-[#17100c] disabled:opacity-50";

/** 칵테일을 먼저 적고 하이볼은 나눠 적는다. */
function Cards({ recipes, more }: { recipes: BarRecipe[]; more: (left: number) => string }) {
  const [all, setAll] = useState(false);
  const sorted = [...recipes].sort((a, b) => Number(a.highball) - Number(b.highball));
  const shown = all ? sorted : sorted.slice(0, FIRST);
  return <>
    {[false, true].map(highball => { const part = shown.filter(r => r.highball === highball); return part.length > 0 && <Fragment key={String(highball)}>
      <h3 className="mt-5 text-sm font-bold text-[#bda98c]">{highball ? "하이볼" : "칵테일"}</h3>
      <ul>{part.map(r => <RecipeCard key={r.id} recipe={r} />)}</ul></Fragment>; })}
    {!all && recipes.length > FIRST && <button type="button" onClick={() => setAll(true)} className={`${LINK} mt-1`}>{more(recipes.length - FIRST)}</button>}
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
  const [wholeShelf, setWholeShelf] = useState(false);
  // 눌러서 고른 병, 또는 종류를 물어볼 흐린 병.
  const [selected, setSelected] = useState<string | null>(null);
  const [talk, setTalk] = useState(false);
  const [dislikes, setDislikesState] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [mood, setMood] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<{ message: string; auth: boolean } | null>(null);
  const [picked, setPicked] = useState<{ data: Promise<CocktailDataInterface>; id: number | null; dislikes: string[] } | null>(null);
  // 이번 방문에 이미 추천한 잔. 다음 추천에서 뺀다.
  const [seen, setSeen] = useState<number[]>([]);
  const [pickView, setPickView] = useState(false);
  const [undo, setUndo] = useState<{ name: string; restore: () => void } | null>(null);
  const [added, setAdded] = useState<{ id: number; name: string; gain: BarRecipe[] } | null>(null);
  const ghostOrder = useRef<string[]>([]);
  const latest = useRef<Items>({ owned: [], bottles: [] });
  const dirty = useRef(false);
  const busy = useRef(false);

  const load = useCallback(() => {
    setError(null);
    homebarApi.get().then(r => { latest.current = itemsOf(r); setItems(latest.current); setBar(r); })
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
    setSeen(last.seen); setMood(last.mood); setTalk(true); setPickView(true);
  }, [uid]);
  const setDislikes = (next: string[]) => { setDislikesState(next); if (uid != null) storeDislikes(uid, next); };

  // 추천을 받다가 로그인하러 다녀온 경우 적어 둔 기분과 못 먹는 것을 되돌린다.
  useEffect(() => {
    const request = takeCocktailDraft(HOMEBAR_KEY)?.request;
    if (request) { setMood(request.currentMood); setTalk(true); setDislikesState(request.dislikes); }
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
      homebarApi.get().then(r => { if (dirty.current || busy.current) return; latest.current = itemsOf(r); setItems(latest.current); setBar(r); }).catch(() => {});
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
    setUndo(null); setAdded(null); setSelected(null);
    const now = latest.current.owned;
    change({ owned: now.includes(id) ? now.filter(x => x !== id) : [...now, id] });
  };
  const focusShelf = (find: (all: HTMLButtonElement[]) => HTMLButtonElement | undefined) => requestAnimationFrame(() =>
    (find([...document.querySelectorAll<HTMLButtonElement>("#homebar-items ul button[data-owned]")]) ?? document.getElementById("homebar-items"))?.focus({ preventScroll: true }));
  const focusNamed = (name: string) => focusShelf(all => all.find(b => b.getAttribute("aria-label") === name));
  const add = (id: number, name: string) => { const gain = safe ? gainOf(safe, id) : []; toggle(id); setAdded({ id, name, gain }); focusNamed(name); };
  /** 병을 뺀 뒤 되돌릴 수 있게 하고, 키보드 초점은 그 자리의 다음 병으로 옮긴다. */
  const remove = (name: string, at: number, next: Partial<Items>, back: () => Partial<Items>) => {
    change(next); setAdded(null); setSelected(null);
    setUndo({ name, restore: () => { change(back()); setUndo(null); focusNamed(name); } });
    focusShelf(all => all[Math.min(at, all.length - 1)]);
  };
  const removeIngredient = (id: number, name: string, at: number) => {
    const place = latest.current.owned.indexOf(id);
    remove(name, at, { owned: latest.current.owned.filter(x => x !== id) }, () => {
      const rest = latest.current.owned.filter(x => x !== id);
      return { owned: [...rest.slice(0, place), id, ...rest.slice(place)] };
    });
  };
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
  const label = !total ? "병을 놓으면 만들 수 있는 잔이 여기에 나와요" : ready.length ? `지금 ${ready.length}잔 만들 수 있어요`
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
  const goTo = (id: string) => requestAnimationFrame(() => {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  });
  // 다 고르면 바뀐 결과로, 전체 재료를 열면 그 목록으로 옮겨 준다.
  const openPicker = (open: boolean) => { setPicking(open); goTo(open ? "homebar-list" : "homebar-results"); };

  const faint = safe ? ghosts(safe, owned, ghostOrder.current) : [];
  const faintNames = faint.map(g => g.name).join("|");
  // 놓았다가 취소한 병이 제자리로 돌아오도록 한 번 보인 순서는 계속 기억한다.
  useEffect(() => { ghostOrder.current = [...new Set([...ghostOrder.current, ...faintNames.split("|")])]; }, [faintNames]);

  const loader = <div className="flex min-h-[60vh] items-center justify-center"><WhiskeyLoader messages={cocktailLoadingMessages} /></div>;
  if (showPick) return (
    <div className="min-h-screen bg-[#1a120d] py-8">
      {asking || !picked ? loader : <Suspense fallback={loader}>
        <AfterScreen dataPromise={picked.data} experienceLevel="home_bar" dislikes={picked.dislikes} homeBarOnly editLabel="내 홈바로 돌아가기"
          onEdit={() => { setAskError(null); closePick(); }} onAnother={() => void ask(true)} anotherError={askError?.message} />
      </Suspense>}
    </div>
  );

  const byId = new Map(bar?.ingredients.map(i => [i.id, i]));
  const mineAll: (ShelfItem & { ingredientId: number | null; written: boolean; remove: () => void })[] = [
    ...owned.flatMap(id => byId.get(id) ?? []).map(i => ({ key: `i${i.id}`, name: i.name, category: i.category, ingredientId: i.id, written: false, at: (n: number) => removeIngredient(i.id, i.name, n) })),
    ...bottles.map(b => ({ key: `b${b.name}`, name: b.name, category: byId.get(b.ingredientId ?? -1)?.category ?? "SPIRIT", ingredientId: b.ingredientId, written: true, at: (n: number) => removeBottle(b, n) })),
  ].map(({ at, ...i }, n, all) => ({ ...i, ghost: false, pressed: selected === i.key, onClick: () => { setUndo(null); setAdded(null); setSelected(selected === i.key ? null : i.key); }, remove: () => at(wholeShelf ? n : n - Math.max(0, all.length - SLOTS + 2)) }));
  // 접힌 선반은 늘 열 칸이라, 재료를 더하거나 빼도 아래가 밀리지 않는다. 많으면 마지막에 놓은 것부터 보인다.
  const folded = mineAll.length > SLOTS - 2 && !wholeShelf;
  const mineShown = folded ? mineAll.slice(2 - SLOTS) : mineAll;
  const slots = Math.ceil((mineShown.length + 2) / SLOTS) * SLOTS;
  const shelf: ShelfItem[] = [...mineShown, ...faint.slice(0, slots - mineShown.length).map((g): ShelfItem => ({
    key: g.kinds.length === 1 ? `i${g.kinds[0].id}` : `g${g.name}`, name: g.name, category: byId.get(g.kinds[0].id)?.category ?? "SPIRIT", ghost: true, gain: !g.recipes.length ? undefined : g.kinds.length > 1 ? `최대 ${g.recipes.length}잔` : `${g.recipes.length}잔 더`,
    pressed: selected === `g${g.name}`, onClick: () => { if (g.kinds.length === 1) add(g.kinds[0].id, g.name); else { setUndo(null); setAdded(null); setSelected(`g${g.name}`); } } }))];
  const held = mineAll.find(i => i.key === selected);
  const asked: Ghost | undefined = faint.find(g => g.kinds.length > 1 && selected === `g${g.name}`);
  const uses = held ? ready.filter(r => r.ingredients.some(i => i.id === held.ingredientId)).length : 0;
  const line = "flex min-h-16 items-center justify-between gap-4 text-sm";
  const act = `${LINK} min-w-11 shrink-0 text-right font-bold text-[#ffb247]`;
  // 선반 바로 아래 한 줄: 방금 한 일과 그다음에 할 수 있는 일을 알린다.
  const below = asked ? <div role="group" aria-label={`가진 ${asked.name} 종류`} className="min-h-16 py-1 text-sm">
      <p className="pt-1">어떤 {asked.name}인가요?</p>
      <div className="flex flex-wrap gap-x-5">{asked.kinds.map(k => <button key={k.id} type="button" onClick={() => add(k.id, k.name)} className={`${LINK} min-w-11 text-left`}>{k.name}</button>)}</div>
    </div>
    : held ? <div className={line}><p role="status">{held.name}{held.written && ` (${byId.get(held.ingredientId ?? -1)?.name ?? "레시피 없음"})`}{uses > 0 && `, 지금 ${uses}잔에 써요`}</p>
      <button type="button" aria-label={`${held.name} 빼기`} onClick={held.remove} className={act}>빼기</button></div>
    : undo ? <div className={line}><p role="status">{undo.name} 재료를 뺐어요.</p><button type="button" onClick={undo.restore} className={act}>되돌리기</button></div>
    : added ? <div className={line}><p role="status">{saveError ? `${added.name} 재료를 저장하지 못했어요.` : `${added.name} 재료를 놓았어요.${added.gain.length ? ` ${added.gain[0].nameKo}${added.gain.length > 1 ? ` 외 ${added.gain.length - 1}잔` : ""}도 만들 수 있어요.` : ""}`}</p>
      <button type="button" onClick={() => toggle(added.id)} className={act}>취소</button></div>
    : <p className={`${line} text-[13px] text-[#bda98c]`}>{total ? "흐린 병이 집에 있으면 눌러 보세요. 적힌 만큼 잔이 늘어요." : "흐린 병 중에 집에 있는 것을 누르면 선반에 놓여요."}</p>;
  // 위는 선반(내 재료와 설정), 아래는 메뉴(만들 수 있는 잔)다.
  const mine = bar && <section id="homebar-items" tabIndex={-1} aria-label="내 재료와 설정" className="scroll-mt-4 outline-none">
    <Shelf items={shelf} />
    {below}
    {saveError && <div role="alert" className="mb-2 bg-[#3a1712] px-4 py-2 text-sm">{saveError === "auth"
      ? <p>로그인이 만료돼 마지막 변경을 저장하지 못했어요. <LoginAgain /></p>
      : saveError === "invalid" ? <p>지금은 고를 수 없는 재료가 섞여 있어 저장하지 못했어요. <button type="button" onClick={() => void repair()} className="min-h-11 font-semibold underline">목록 새로 받고 다시 저장</button></p>
      : saveError === "offline" ? <p>인터넷 연결이 끊겨 저장하지 못했어요. 연결되면 자동으로 다시 저장해요. 결과는 저장된 재료 기준이에요.</p>
      : <p>마지막 변경을 저장하지 못했어요. 결과는 저장된 재료 기준이에요. <button type="button" onClick={() => void save()} className="min-h-11 font-semibold underline">다시 시도</button></p>}</div>}
    <div className="flex flex-wrap justify-between gap-x-5">
      <button type="button" aria-expanded={picking} onClick={() => picking ? setPicking(false) : openPicker(true)} className={LINK}>{picking ? "전체 재료 닫기" : "전체 재료에서 찾기"}</button>
      {(folded || wholeShelf) && <button type="button" onClick={() => setWholeShelf(!wholeShelf)} className={LINK}>{folded ? `${total}개 모두 보기` : "선반 접기"}</button>}
    </div>
    {picking && <section aria-labelledby="homebar-list" className="pb-2 pt-4">
      <h2 id="homebar-list" tabIndex={-1} className="scroll-mt-4 text-xl font-bold outline-none">전체 재료</h2>
      <IngredientPicker all={bar.ingredients} owned={owned} bottles={bottles} gain={id => safe ? gainOf(safe, id).length : 0} onToggle={toggle}
        onBottles={next => { setUndo(null); setAdded(null); setSelected(null); change({ bottles: next }); }} />
      {total > 0 && <div className="sticky bottom-0 z-10 bg-[#17100c] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-2">
        <p aria-live="polite" className="mb-1 text-center text-[13px]">{saveError ? "저장하지 못한 변경이 있어요" : label}</p>
        <button type="button" onClick={() => openPicker(false)} className={FILLED}>완료, {total}개 골랐어요</button>
      </div>}
    </section>}
    {total > 0 && <div role="group" aria-label="못 먹는 것">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">못 먹는 것 <span className="text-[#bda98c]">{dislikes.length ? `${dislikes.join(", ")} 빼는 중` : "아직 안 골랐어요"}</span></p>
        <button type="button" aria-expanded={choosing} onClick={() => setChoosing(!choosing)} className={`${LINK} min-w-11 shrink-0 text-right`}>{choosing ? "접기" : dislikes.length ? "바꾸기" : "고르기"}</button>
      </div>
      {choosing && <div className="grid grid-cols-3 gap-x-3">{Object.keys(DISLIKES).map(d => { const on = dislikes.includes(d); return (
        <Check key={d} label={d} checked={on} onChange={() => setDislikes(on ? dislikes.filter(x => x !== d) : [...dislikes, d])} />); })}</div>}
      <p className={NOTE}>{choosing && "고르면 추천과 아래 목록에서 빼고, 이 기기에 기억해 둬요. "}재료에 표시된 것만 걸러지니 제품 라벨도 꼭 확인하세요.</p>
    </div>}
  </section>;
  const kind = alcoholic ? "칵테일" : "무알콜 칵테일";
  // AI 칸은 쓸 수 없을 때도 숨기지 않고 이유를 한 문단으로 알려 준다.
  const canAsk = choices > 1;
  const why = makeable.length ? `지금 ${ready.length || similar.length}잔 중 AI가 고를 수 있는 것은 ${choices}잔이에요. 2잔부터 골라 드려요.${left ? ` ${left}은 AI가 고르지 않아요.` : ""}`
    : "AI가 고를 수 있는 칵테일이 2잔 이상이면, 기분을 참고해 한 잔을 골라 줘요.";
  const aiNote = <span id="homebar-ai-note" className={NOTE}>{!canAsk ? why : !fresh ? `AI가 고를 수 있는 ${kind} ${choices}잔을 모두 추천해 드렸어요.`
    : `AI가 ${kind} ${choices}잔 중에서 기분을 참고해 골라요. 추천 1회를 써요.${fresh < choices ? ` 이미 추천한 ${choices - fresh}잔은 빼고 골라요.` : ""}`}</span>;
  // 메뉴의 첫 줄이다. 고를 수 없을 때도 숨기지 않고 이유를 적는다.
  const aiCard = total > 0 && <section aria-label="바텐더에게 맡기기" className="flex flex-col border-b border-[#3a2a1f] pb-3">
    {canAsk ? <button type="button" id="homebar-ai" aria-expanded={talk} onClick={() => setTalk(!talk)} className="grid scroll-mt-4 grid-cols-[1fr_auto] gap-x-4 pt-3 text-left">
      <span className="text-[17px] font-bold text-[#ffb247]">바텐더에게 맡기기</span><span className="text-sm underline underline-offset-4">{talk ? "접기" : "부탁하기"}</span>{aiNote}</button>
      : <div id="homebar-ai" tabIndex={-1} className="scroll-mt-4 pt-3 outline-none"><p className="text-[17px] font-bold">바텐더에게 맡기기</p>{aiNote}</div>}
    {canAsk && talk && <div className="mt-2 flex flex-col gap-3">
      <input aria-label="오늘 기분은 어때요? (선택)" value={mood} onChange={e => setMood(e.target.value)} maxLength={100} placeholder="오늘 기분은 어때요? (선택)" className="min-h-11 w-full rounded-none border-b border-[#8d7355] bg-transparent text-base placeholder:text-[#bda98c]" />
      <button type="button" disabled={saving || asking || !fresh} aria-describedby="homebar-ai-note" onClick={() => void ask()} className={FILLED}>한 잔 부탁해요</button>
    </div>}
    {canAsk && !fresh && <button type="button" onClick={() => setSeen([])} className={`${LINK} self-start`}>추천한 잔도 다시 넣기</button>}
    {askError && <div role="alert" className="mt-2 text-sm text-[#ffb4a2]"><p>{askError.message}</p>
      {askError.auth ? <LoginAgain /> : askError.message === DAILY_LIMIT_MESSAGE && <p>내일 다시 이용할 수 있어요. 아래 목록은 계속 볼 수 있어요.</p>}</div>}
    {(picked || (canAsk && talk)) && <div className="flex flex-wrap gap-x-5">
      {picked && <button type="button" onClick={() => { window.history.pushState(null, "", PICK_URL); setPickView(true); }} className={LINK}>방금 추천받은 잔 다시 보기</button>}
      {canAsk && talk && <Link href="/cocktail" onClick={() => saveCocktailDraft(draft)} className={`${LINK} inline-flex items-center`}>맛·도수까지 자세히 고르기</Link>}
      {canAsk && talk && left && <details className="text-sm open:basis-full"><summary className="flex min-h-11 cursor-pointer list-none items-center underline underline-offset-4 [&::-webkit-details-marker]:hidden">왜 {choices}잔 중에서만 고르나요?</summary><p className={NOTE}>{left}은 AI가 고르지 않아요. 아래 메뉴에서 바로 보세요.</p></details>}
    </div>}
  </section>;
  const similarList = similar.length > 0 && <section>
    <h2 className="text-lg font-bold">비슷한 술로 만들 수 있는 {similar.length}잔</h2>
    <p className={NOTE}>레시피에 적힌 술 대신 가진 술을 써요. 맛은 조금 다를 수 있어요.</p>
    <Cards recipes={similar} more={n => `비슷한 레시피 ${n}개 더 보기`} />
  </section>;

  return (
    <main className="wood-table-spotlight min-h-screen break-keep px-4 pb-12 pt-4 text-[#f3eadb] sm:pt-8">
      <div className="mx-auto max-w-2xl">
        <Link href="/main" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">메인으로</Link>
        <div className="mb-4 mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
          <h1 className="text-2xl font-bold">내 홈바</h1>
          {bar && <h2 className="text-sm text-[#bda98c]">{total ? `가진 재료 ${total}개` : "집에 있는 술부터 눌러 주세요"}</h2>}
        </div>
        {error && <div role="alert" className="text-sm">{error === "auth" ? <p>로그인이 만료됐어요. <LoginAgain /></p>
          : <><p>홈바를 불러오지 못했어요.</p><button type="button" onClick={load} className={LINK}>다시 시도</button></>}</div>}
        {!bar && !error && <p role="status" className="text-sm">불러오는 중…</p>}
        {bar && <>
          {mine}
          <div id="homebar-results" tabIndex={-1} aria-busy={saving} className="mt-8 flex scroll-mt-4 flex-col gap-8 outline-none">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <h2 role="status" className="text-[22px] font-bold leading-snug">{label}</h2>
                {ready.length > 1 && <select aria-label="어떤 맛을 먼저 볼까요?" value={taste} onChange={e => setTaste(e.target.value as Taste)} className="min-h-11 shrink-0 bg-transparent text-sm [color-scheme:dark]">
                  {(Object.keys(TASTES) as Taste[]).map(t => <option key={t} value={t} className="bg-[#17100c]">{TASTES[t]}</option>)}</select>}
              </div>
              {removed > 0 && <p className={NOTE}>못 먹는 것이 든 {removed}잔은 뺐어요.</p>}
              {ready.length > 0 && <p className={NOTE}>이름을 누르면 만드는 법이 나와요.</p>}
              {aiCard}
              {ready.length > 0 && <Cards recipes={ready} more={n => `${n}잔 더 보기`} />}
            </div>
            {similarList}
            {total > 0 && <p className={NOTE}>얼음과 물, &lsquo;선택&rsquo; 재료는 없어도 만들 수 있는 것으로 봐요.</p>}
          </div>
        </>}
        <p className="mt-8 text-[12px] leading-relaxed text-[#b8a88c]">과다한 음주는 건강에 해롭습니다. 임신 중 음주는 태아의 건강을 해칠 수 있습니다. 음주운전은 자신과 다른 사람의 생명을 위태롭게 할 수 있습니다.</p>
      </div>
    </main>
  );
}
