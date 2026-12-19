import { test } from "node:test";
import assert from "node:assert/strict";
import { allergens, byTaste, matchesTaste, optionsFor, recommendableCount, SECTIONS, TASTES, type BarRecipe, type Taste } from "./homebar";

const recipe = (id: number, tasteTags: string[], extra: Partial<BarRecipe> = {}): BarRecipe => ({
  id, nameKo: `r${id}`, highball: false, recommendable: true, abvPercent: 10, verification: null, tasteTags, methodSteps: [], bartenderNote: null, ingredients: [], ...extra,
});

test("맛은 순서만 바꾸고 레시피를 빼지 않는다", () => {
  const all = [recipe(1, ["SWEET", "BITTER"]), recipe(2, ["DRY"]), recipe(3, ["CREAMY"]), recipe(4, ["SPICY", "SOUR"])];
  const first: Record<Taste, number> = { ANY: 1, CLEAN: 2, SWEET: 1, SOUR: 4, CREAMY: 3, SPICY: 4 };
  for (const taste of Object.keys(TASTES) as Taste[]) {
    const sorted = byTaste(all, taste);
    assert.equal(sorted[0].id, first[taste], taste);
    assert.deepEqual(sorted.map(r => r.id).sort(), [1, 2, 3, 4]);
  }
  assert.equal(matchesTaste(["BITTER", "SWEET"], "CLEAN"), false);
});

test("재료는 분류로 나누고, 검색하면 모든 분류에서 띄어쓰기 없이도 찾는다", () => {
  const all = [{ id: 1, name: "토닉 워터", category: "MIXER" }, { id: 2, name: "라임 주스", category: "JUICE" }, { id: 3, name: "진", category: "SPIRIT" }];
  assert.deepEqual(optionsFor(all, 0, "").map(i => i.id), [3]);
  assert.deepEqual(optionsFor(all, 2, "").map(i => i.id), [1, 2]);
  assert.deepEqual(optionsFor(all, 0, "토닉워").map(i => i.id), [1]);
  // BE의 재료 분류가 모두 어느 칸에든 들어간다.
  assert.deepEqual(SECTIONS.flatMap(s => s.categories).sort(), ["GARNISH", "JUICE", "LIQUEUR", "MIXER", "OTHER", "SPIRIT", "SYRUP"]);
});

test("추천 가능한 수는 하이볼 전용을 빼고 알코올 선택에 맞춘다", () => {
  const bar = { ingredients: [], owned: [], oneMore: [], ready: [recipe(1, []), recipe(2, [], { recommendable: false, highball: true }), recipe(3, [], { abvPercent: 0 })] };
  assert.equal(recommendableCount(bar, false), 1);
  assert.equal(recommendableCount(bar, true), 1);
});

test("알레르기 표시는 술 표시를 빼고 선택 재료까지 모은다", () => {
  const ing = (allergenTags: string[], optional = false) => ({ id: 1, name: "x", amountText: "1", optional, allergenTags });
  assert.deepEqual(allergens(recipe(1, [], { ingredients: [ing(["ALCOHOL", "NUT"]), ing(["EGG"], true), ing(["NUT"])] })), ["견과류", "계란"]);
  assert.deepEqual(allergens(recipe(1, [], { ingredients: [ing(["ALCOHOL"])] })), []);
});
