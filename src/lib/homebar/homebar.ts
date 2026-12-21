import type { Verification } from "@/lib/highball/match";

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
export type HomeBar = { ingredients: BarOption[]; owned: number[]; bottles: Bottle[]; ready: BarRecipe[]; oneMore: { name: string; recipes: BarRecipe[] }[] };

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
const BRANDS = new Set(["산토리 가쿠빈", "산토리 토키", "듀어스", "조니워커 블랙", "조니워커 레드", "발렌타인 파이니스트", "벨즈 또는 화이트 호스", "제임슨", "짐빔 화이트", "잭 다니엘", "잭 다니엘 애플", "바카디 아녜호 콰트로", "바카디 라즈베리", "디사론노", "깔루아"]);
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
/** 못 먹는 것이 든 레시피를 뺀다(선택 재료 포함). AI 후보를 고르는 BE와 같은 기준이다. */
export function withoutDisliked(bar: HomeBar, dislikes: string[]): HomeBar {
  const safe = (r: BarRecipe) => !r.ingredients.some(i => dislikes.some(d => i.allergenTags.includes(DISLIKES[d]) || i.name.includes(d)));
  return { ...bar, ready: bar.ready.filter(safe), oneMore: bar.oneMore.map(g => ({ ...g, recipes: g.recipes.filter(safe) })).filter(g => g.recipes.length) };
}

/** 처음 온 사람에게 먼저 보여 줄, 흔하고 쓰는 레시피가 많은 재료. */
export const STARTERS: { title: string; names: string[] }[] = [
  { title: "집에 있는 술", names: ["위스키", "진", "보드카", "화이트 럼", "소주", "데킬라"] },
  { title: "집에 있는 음료", names: ["소다수", "토닉 워터", "진저 에일", "콜라"] },
];

/** 칵테일 추천이 고를 수 있는, 가진 재료 그대로 만드는 칵테일 수. */
export const recommendableCount = (bar: HomeBar, nonAlcoholic: boolean) =>
  bar.ready.filter(r => r.recommendable && !r.swaps.length && (r.abvPercent === 0) === nonAlcoholic).length;
