import type { Verification } from "@/lib/highball/match";

export const HOMEBAR_ENABLED = process.env.NEXT_PUBLIC_HOMEBAR_ENABLED === "true";

export type BarOption = { id: number; name: string; category: string };
export type BarRecipe = {
  id: number; nameKo: string; highball: boolean; recommendable: boolean; abvPercent: number; verification: Verification | null;
  tasteTags: string[]; methodSteps: string[]; bartenderNote: string | null;
  ingredients: { id: number; name: string; amountText: string; optional: boolean; allergenTags: string[] }[];
};
export type HomeBar = { ingredients: BarOption[]; owned: number[]; ready: BarRecipe[]; oneMore: { name: string; recipes: BarRecipe[] }[] };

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

/** 칵테일 추천이 고를 수 있는, 지금 만들 수 있는 칵테일 수. */
export const recommendableCount = (bar: HomeBar, nonAlcoholic: boolean) =>
  bar.ready.filter(r => r.recommendable && (r.abvPercent === 0) === nonAlcoholic).length;
