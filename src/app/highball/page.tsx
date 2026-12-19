"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { highballApi } from "@/api/highballApi";
import { PaperPage } from "@/components/PaperPage";
import { rememberPath } from "@/lib/loginRedirect";
import { ApiResponseError } from "@/api/apiClient";
import { useAuthStore } from "@/store/authStore";
import { HOMEBAR_ENABLED } from "@/lib/homebar/homebar";
import { AVOID, brandsOf, emptySelection, isBrandRecipe, LIQUORS, match, MIXERS, parseAvoid, recommend, resultLabel, TASTES, type Avoid, type Highball, type Selection, type Taste } from "@/lib/highball/match";
import HighballList from "./_components/HighballList";
import ResultBar from "./_components/ResultBar";

const STORE = "highball.selection";
const MAIN_LIQUORS = ["WHISKY", "SOJU", "GIN", "VODKA", "RUM", "TEQUILA"];
const MORE_LIQUORS = ["COGNAC", "HWAYO", "YEONTAI"];
const MAIN_MIXERS = ["SODA", "TONIC", "GINGER_ALE", "COLA"];

function Chips({ label, options, selected, onToggle, big }: { big?: boolean; label: string; options: [string, string][]; selected: string[]; onToggle: (v: string) => void }) {
  if (!options.length) return null;
  return (
    <fieldset>
      <legend className="text-sm font-bold">{label}</legend>
      <div className={big ? "mt-2 grid grid-cols-3 gap-2" : "mt-2 flex flex-wrap gap-2"}>{options.map(([value, text]) =>
        <button key={value} type="button" aria-pressed={selected.includes(value)} onClick={() => onToggle(value)}
          className={`rounded-sm border px-3 transition motion-safe:active:scale-95 ${big ? "min-h-14 text-sm" : "min-h-11 text-[13px]"} ${selected.includes(value) ? "border-[#2d2017] bg-[#4a3728]/10 font-bold" : "border-[#4a3728]/30"}`}>
          {selected.includes(value) ? "✓ " : ""}{text}</button>)}</div>
    </fieldset>
  );
}

export default function HighballPage() {
  const { isAuthenticated } = useAuthStore();
  const [all, setAll] = useState<Highball[] | null>(null);
  const [error, setError] = useState<"failed" | "auth" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sel, setSel] = useState<Selection>(emptySelection);
  const [restored, setRestored] = useState(false);
  const [taste, setTaste] = useState<Taste>("ANY");
  const [more, setMore] = useState({ liqueur: false, liquor: false, mixer: false });

  useEffect(() => {
    try { const avoid = parseAvoid(localStorage.getItem(STORE)); setSel(s => ({ ...s, avoid })); } catch { /* 저장소를 못 쓰면 매번 처음부터 고른다. */ }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(STORE, JSON.stringify({ avoid: sel.avoid })); } catch { /* 위와 같음 */ }
  }, [sel.avoid, restored]);
  useEffect(() => {
    if (!isAuthenticated) return;
    setError(null);
    highballApi.list().then(r => { setAll(r.items); setError(null); })
      .catch(e => setError(e instanceof ApiResponseError && e.status === 401 ? "auth" : "failed"));
  }, [isAuthenticated, attempt]);

  const result = useMemo(() => match(all ?? [], sel), [all, sel]);
  const list = useMemo(() => recommend(result.ready, taste), [result, taste]);
  // 레시피에 실제로 있는 것만 고르게 한다.
  const groups = useMemo(() => new Set((all ?? []).flatMap(h => h.ingredients.map(i => i.pickGroup))), [all]);
  const options = (keys: string[], labels: Record<string, string>) => keys.filter(g => groups.has(g)).map(g => [g, labels[g]] as [string, string]);
  const toggle = (key: keyof Selection, v: string) =>
    setSel(s => ({ ...s, [key]: (s[key] as string[]).includes(v) ? (s[key] as string[]).filter(x => x !== v) : [...(s[key] as string[]), v] }));

  const liqueurs = Object.keys(LIQUORS).filter(g => !MAIN_LIQUORS.includes(g) && !MORE_LIQUORS.includes(g));
  const showLiqueur = more.liqueur || sel.liquors.some(g => liqueurs.includes(g));
  const showLiquor = more.liquor || sel.liquors.some(g => MORE_LIQUORS.includes(g));
  const otherMixers = Object.keys(MIXERS).filter(g => !MAIN_MIXERS.includes(g));
  const showMixer = more.mixer || sel.mixers.some(g => otherMixers.includes(g));
  const link = "min-h-11 self-start text-sm underline underline-offset-2";

  const label = resultLabel(list.length, result.oneMore.length, sel.mixers.length > 0);

  return (<>
    <PaperPage title="하이볼" wide>
      {error === "auth" && <p role="alert" className="text-sm text-red-800">로그인이 만료됐어요. <Link href="/login" onClick={() => rememberPath("/highball")} className="font-semibold underline">다시 로그인</Link></p>}
      {error === "failed" && <div role="alert" className="text-sm text-red-800"><p>목록을 불러오지 못했어요.</p>
        <button type="button" onClick={() => setAttempt(n => n + 1)} className="btn-stamp mt-2 font-semibold">다시 시도</button></div>}
      {!all && !error && <p role="status" className="text-sm">불러오는 중…</p>}
      {all && <div className="flex flex-col gap-6">
        <h2 className="-mt-4 font-serif text-lg font-bold">오늘 뭐로 만들까요?</h2>
        {HOMEBAR_ENABLED && <Link href="/homebar" className="-mt-6 inline-flex min-h-11 items-center self-start text-sm underline underline-offset-2">가진 재료를 저장해 두려면 내 홈바로 →</Link>}
        <div className="flex flex-col gap-2">
          <Chips big label="가진 술" options={options(MAIN_LIQUORS, LIQUORS)} selected={sel.liquors} onToggle={v => toggle("liquors", v)} />
          <div className="flex gap-4">
            {!showLiqueur && options(liqueurs, LIQUORS).length > 0 && <button type="button" onClick={() => setMore(m => ({ ...m, liqueur: true }))} className={link}>리큐르 고르기</button>}
            {!showLiquor && options(MORE_LIQUORS, LIQUORS).length > 0 && <button type="button" onClick={() => setMore(m => ({ ...m, liquor: true }))} className={link}>코냑·화요·연태</button>}
          </div>
          {showLiquor && <Chips label="그 밖의 술" options={options(MORE_LIQUORS, LIQUORS)} selected={sel.liquors} onToggle={v => toggle("liquors", v)} />}
          {showLiqueur && <Chips label="리큐르" options={options(liqueurs, LIQUORS)} selected={sel.liquors} onToggle={v => toggle("liquors", v)} />}
          {sel.liquors.includes("WHISKY") && <details>
            <summary className="min-h-11 cursor-pointer py-3 text-sm">위스키 상표 고르기 (선택)</summary>
            <Chips label="위스키 상표" options={brandsOf(all).map(b => [b, b])} selected={sel.brands} onToggle={v => toggle("brands", v)} />
          </details>}
        </div>
        <div className="flex flex-col gap-2">
          <Chips label="집에 있는 것 (선택)" options={options(MAIN_MIXERS, MIXERS)} selected={sel.mixers} onToggle={v => toggle("mixers", v)} />
          {showMixer ? <Chips label="다른 재료" options={options(otherMixers, MIXERS)} selected={sel.mixers} onToggle={v => toggle("mixers", v)} />
            : <button type="button" onClick={() => setMore(m => ({ ...m, mixer: true }))} className={link}>다른 재료 더 보기</button>}
        </div>
        <Chips label="어떤 맛이 좋아요?" options={Object.entries(TASTES)} selected={[taste]} onToggle={v => setTaste(v as Taste)} />
        <details open={sel.avoid.length > 0 || undefined}>
          <summary className="min-h-11 cursor-pointer py-3 text-sm">못 먹는 것{sel.avoid.length > 0 && ` · ${sel.avoid.map(a => AVOID[a]).join(", ")}`}</summary>
          <Chips label="빼고 볼 재료" options={Object.entries(AVOID)} selected={sel.avoid} onToggle={v => toggle("avoid", v as Avoid)} />
        </details>
        <div id="highball-results" tabIndex={-1} className="scroll-mt-4 border-t border-[#4a3728]/30 pt-4 outline-none">
          {sel.liquors.length ? <><HighballList label={label} list={list} oneMore={result.oneMore} taste={taste} /><p className="mt-4 text-xs text-stone-700">{sel.mixers.length ? "" : "집에 있는 것을 고르면 바로 만들 수 있는 것만 보여요. "}{list.some(isBrandRecipe) ? "상표가 붙은 하이볼도 가진 위스키로 그대로 만들 수 있어요. " : ""}얼음과 가니시는 있다고 볼게요.</p></>
            : <p role="status" className="text-sm">가진 술을 누르면 여기에 바로 나와요.</p>}
        </div>
      </div>}
      <p className="mt-8 border-t border-[#4a3728]/20 pt-3 text-[11px] leading-relaxed text-stone-500">과다한 음주는 건강에 해롭습니다. 임신 중 음주는 태아의 건강을 해칠 수 있습니다. 음주운전은 자신과 다른 사람의 생명을 위태롭게 할 수 있습니다.</p>
    </PaperPage>
    {all && sel.liquors.length > 0 && <ResultBar targetId="highball-results" label={label} />}
  </>);
}
