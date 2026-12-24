import type { Verification } from "@/lib/highball/match";
import type { CocktailDataInterface } from "@/type/CocktailDataInterface";

export const HOMEBAR_ENABLED = process.env.NEXT_PUBLIC_HOMEBAR_ENABLED === "true";

export type BarOption = { id: number; name: string; category: string };
/** 목록에 없어 직접 적은 술. ingredientId는 고른 가까운 종류이고, 맞는 종류가 없으면 null. */
export type Bottle = { name: string; ingredientId: number | null };
export type BarRecipe = {
  id: number; nameKo: string; highball: boolean; recommendable: boolean; abvPercent: number; verification: Verification | null;
  tasteTags: string[]; methodSteps: string[]; bartenderNote: string | null;
  ingredients: { id: number; name: string; amountText: string; optional: boolean; allergenTags: string[] }[];
  /** 비어 있지 않으면 적힌 술 대신 비슷한 술로 만드는 잔이다. */
  swaps: { need: string; use: string }[];
};
/** options는 이 묶음에서 빠진 재료들이고, 하나를 가지면 recipes를 만들 수 있다. */
export type OneMore = { name: string; options: { id: number; name: string }[]; recipes: BarRecipe[] };
export type HomeBar = { ingredients: BarOption[]; owned: number[]; bottles: Bottle[]; ready: BarRecipe[]; oneMore: OneMore[] };

export const SECTIONS: { title: string; categories: string[] }[] = [
  { title: "술", categories: ["SPIRIT"] },
  { title: "리큐르", categories: ["LIQUEUR"] },
  { title: "탄산·주스", categories: ["MIXER", "JUICE"] },
  { title: "시럽·청", categories: ["SYRUP"] },
  { title: "과일·허브", categories: ["GARNISH"] },
  { title: "그 밖", categories: ["OTHER"] },
];

/** 검색어가 있으면 분류와 관계없이 이름으로 찾는다. */
export function optionsFor(all: BarOption[], section: number, query: string): BarOption[] {
  const q = query.replace(/\s/g, "").toLowerCase();
  return q ? all.filter(i => i.name.replace(/\s/g, "").toLowerCase().includes(q)) : all.filter(i => SECTIONS[section].categories.includes(i.category));
}

export const MAX_NAME = 40;
export const MAX_BOTTLES = 50;
/** 공백과 보이지 않는 문자를 정리한다. BE의 BLANKS와 같다. */
export const cleanName = (name: string) => name.replace(/[\s\p{Z}\p{C}]+/gu, " ").trim();

// shortcut: 상표 재료를 이름으로 적어 뺀다, 재료 표에 상표 표시가 생기면 그것을 쓴다.
export const BRANDS = new Set(["산토리 가쿠빈", "산토리 토키", "듀어스", "조니워커 블랙", "조니워커 레드", "발렌타인 파이니스트", "벨즈 또는 화이트 호스", "제임슨", "짐빔 화이트", "잭 다니엘", "잭 다니엘 애플", "바카디 아녜호 콰트로", "바카디 라즈베리", "디사론노", "깔루아"]);
/** 직접 적은 술에 고를 수 있는 종류. 상표 이름은 종류가 아니므로 뺀다. */
export const kindsFor = (all: BarOption[]) => SECTIONS.slice(0, 2).map(s => ({ title: s.title, options: all.filter(i => s.categories.includes(i.category) && !BRANDS.has(i.name)) }));

export const itemCount = (bar: Pick<HomeBar, "owned" | "bottles">) => bar.owned.length + bar.bottles.length;

export type Taste = "ANY" | "CLEAN" | "SWEET" | "SOUR" | "CREAMY" | "SPICY";
export const TASTES: Record<Taste, string> = { ANY: "아무거나", CLEAN: "깔끔하게", SWEET: "달콤하게", SOUR: "상큼하게", CREAMY: "부드럽게", SPICY: "매콤하게" };

export function matchesTaste(tags: string[], taste: Taste): boolean {
  if (taste === "CLEAN") return (tags.includes("DRY") || tags.includes("BITTER")) && !tags.includes("SWEET");
  return taste === "ANY" || tags.includes(taste);
}

/** 맛은 거르지 않고 앞에 둔다. 고른 맛이 없다고 결과가 비지 않는다. */
export const byTaste = (recipes: BarRecipe[], taste: Taste) =>
  [...recipes].sort((a, b) => Number(matchesTaste(b.tasteTags, taste)) - Number(matchesTaste(a.tasteTags, taste)));

const ALLERGENS: Record<string, string> = {
  PEACH: "복숭아", NUT: "견과류", CITRUS: "감귤류", COCONUT: "코코넛", DAIRY: "유제품", EGG: "계란", MINT: "민트", CINNAMON: "계피", CUCUMBER: "오이", OLIVE: "올리브",
  UNVERIFIED: "성분 미확인",
};
/** 재료에 표시된 것만 모은다. 비어 있어도 "알레르기 재료가 없다"는 뜻은 아니다. */
export const allergens = (r: BarRecipe) => [...new Set(r.ingredients.flatMap(i => i.allergenTags))].flatMap(t => ALLERGENS[t] ?? []);

/** 재료 목록으로 걸러낼 수 있는 못 먹는 것과 그 성분 표시. BE CocktailCandidateSelector의 dislikeTags와 같아야 한다. */
export const DISLIKES: Record<string, string> = {
  민트: "MINT", 오이: "CUCUMBER", "계란 흰자": "EGG", 시나몬: "CINNAMON", 고수: "CILANTRO", 올리브: "OLIVE", 견과류: "NUT", 유제품: "DAIRY", 코코넛: "COCONUT",
};
/** 못 먹는 것은 이 기기에만 사용자별로 기억한다. 알 수 없는 값은 버린다. */
const dislikeKey = (uid: number) => `rw:homebar-dislikes:${uid}`;
export function loadDislikes(uid: number): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(dislikeKey(uid)) ?? "[]"); return Array.isArray(v) ? v.filter((d): d is string => typeof d === "string" && d in DISLIKES) : []; }
  catch { return []; }
}
export function storeDislikes(uid: number, dislikes: string[]) {
  try { localStorage.setItem(dislikeKey(uid), JSON.stringify(dislikes)); } catch { /* 저장소를 못 쓰면 이번 방문 동안만 기억한다. */ }
}
/** 못 먹는 것이 든 레시피를 뺀다(선택 재료 포함). AI 후보를 고르는 BE와 같은 기준이다. */
export function withoutDisliked(bar: HomeBar, dislikes: string[]): HomeBar {
  const safe = (r: BarRecipe) => !r.ingredients.some(i => dislikes.some(d => i.allergenTags.includes(DISLIKES[d]) || i.name.includes(d)));
  return { ...bar, ready: bar.ready.filter(safe), oneMore: bar.oneMore.flatMap(g => {
    const recipes = g.recipes.filter(safe);
    return recipes.length ? { ...g, recipes, options: g.options.filter(o => recipes.some(r => r.ingredients.some(i => i.id === o.id))) } : [];
  }) };
}

/** "재료 하나만 더"에서 고르게 할 재료. 종류가 있으면 상표는 묻지 않는다. */
export function missingKinds(g: OneMore) {
  const kinds = g.options.filter(o => !BRANDS.has(o.name));
  return kinds.length ? kinds : g.options;
}

/** 처음 온 사람에게 먼저 보여 줄, 흔하고 쓰는 레시피가 많은 재료. */
export const STARTERS = ["위스키", "진", "보드카", "화이트 럼", "소주", "소다수", "토닉 워터", "진저 에일", "콜라", "라임 주스"];

/** 선반에 흐리게 놓는 병: 아직 없지만 있으면 잔이 늘어나는 재료. kinds가 여럿이면 눌렀을 때 종류를 묻는다. */
export type Ghost = { name: string; kinds: { id: number; name: string }[]; recipes: BarRecipe[] };
/** 잔이 많이 느는 순서로 놓고 모자라면 흔한 재료로 채운다. before에 있던 병은 앞에 두어 누르는 사이 자리가 바뀌지 않게 한다. */
export function ghosts(bar: HomeBar, owned: number[], before: string[] = []): Ghost[] {
  const more = bar.oneMore.flatMap((g): Ghost[] => {
    const kinds = missingKinds(g);
    // 방금 넣은 재료는 저장된 결과가 오기 전이라도 뺀다.
    return !kinds.length || kinds.some(k => owned.includes(k.id)) ? [] : kinds.length === 1 ? [{ name: kinds[0].name, kinds, recipes: gainOf(bar, kinds[0].id) }] : [{ name: g.name, kinds, recipes: g.recipes }];
  });
  const common = STARTERS.flatMap(n => bar.ingredients.filter(i => i.name === n && !owned.includes(i.id))).map((i): Ghost => ({ name: i.name, kinds: [i], recipes: [] }));
  const all = [...more, ...common].filter((g, n, list) => list.findIndex(x => x.name === g.name) === n);
  const place = (g: Ghost) => { const at = before.indexOf(g.name); return at < 0 ? before.length : at; };
  return all.sort((a, b) => place(a) - place(b));
}
/** 그 재료 하나를 더하면 만들 수 있는 잔. */
export const gainOf = (bar: HomeBar, id: number) => bar.oneMore.flatMap(g => g.recipes.filter(r => g.options.some(o => o.id === id) && r.ingredients.some(i => i.id === id)));

/** 칵테일 추천이 고를 수 있는, 가진 재료 그대로 만드는 칵테일 수. */
export const recommendableCount = (bar: HomeBar, nonAlcoholic: boolean, seen: number[] = []) =>
  bar.ready.filter(r => r.recommendable && !r.swaps.length && (r.abvPercent === 0) === nonAlcoholic && !seen.includes(r.id)).length;

/** 방금 받은 추천. 뒤로·앞으로·새로고침에도 추천을 다시 부르지 않게 이 탭에만 사용자별로 맡긴다. */
export type LastPick = { uid: number; data: CocktailDataInterface; seen: number[]; mood: string; dislikes: string[] };
const PICK_KEY = "rw:homebarPick";
export function storePick(pick: LastPick | null) {
  try { if (pick) sessionStorage.setItem(PICK_KEY, JSON.stringify(pick)); else sessionStorage.removeItem(PICK_KEY); } catch { /* 저장소를 못 쓰면 새로고침 때 결과가 사라진다. */ }
}
export function loadPick(uid: number): LastPick | null {
  try { const p = JSON.parse(sessionStorage.getItem(PICK_KEY) ?? "null"); return p?.uid === uid && typeof p.data?.cocktailName === "string" && Array.isArray(p.seen) && Array.isArray(p.dislikes) && typeof p.mood === "string" ? p : null; }
  catch { return null; }
}
