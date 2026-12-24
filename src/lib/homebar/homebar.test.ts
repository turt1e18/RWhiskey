import { test } from "node:test";
import assert from "node:assert/strict";
import { allergens, byTaste, cleanName, DISLIKES, itemCount, kindsFor, matchesTaste, optionsFor, recommendableCount, SECTIONS, TASTES, withoutDisliked, type BarRecipe, type Taste } from "./homebar";

const recipe = (id: number, tasteTags: string[], extra: Partial<BarRecipe> = {}): BarRecipe => ({
  id, nameKo: `r${id}`, highball: false, recommendable: true, abvPercent: 10, verification: null, tasteTags, methodSteps: [], bartenderNote: null, ingredients: [], swaps: [], ...extra,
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

test("직접 적은 술: 이름을 정리하고, 종류에는 술만 상표 없이 나온다", () => {
  assert.equal(cleanName(" 봄베이\u00a0 사파이어\u200b\u0000 "), "봄베이 사파이어");
  assert.equal(cleanName("\u200b \n"), "");
  const all = [{ id: 1, name: "진", category: "SPIRIT" }, { id: 2, name: "제임슨", category: "SPIRIT" }, { id: 3, name: "커피 리큐르", category: "LIQUEUR" }, { id: 4, name: "소다수", category: "MIXER" }];
  assert.deepEqual(kindsFor(all).map(g => [g.title, g.options.map(o => o.id)]), [["술", [1]], ["리큐르", [3]]]);
  assert.equal(itemCount({ owned: [1], bottles: [{ name: "지평 막걸리", ingredientId: null }] }), 2);
});

test("못 먹는 것: 성분 표시나 이름에 있으면 선택 재료라도 빼고, 빈 묶음은 남기지 않는다", () => {
  const ing = (name: string, allergenTags: string[], optional = false) => ({ id: 1, name, amountText: "1", optional, allergenTags });
  const nut = recipe(1, [], { ingredients: [ing("오르지 시럽", ["NUT"])] });
  const egg = recipe(2, [], { ingredients: [ing("계란 노른자", ["EGG"], true)] });
  const named = recipe(3, [], { ingredients: [ing("고수 잎", [])] });
  const plain = recipe(4, [], { ingredients: [ing("진", ["ALCOHOL"])] });
  const bar = { ingredients: [], owned: [], bottles: [], ready: [nut, egg, named, plain], oneMore: [{ name: "오르지 시럽", recipes: [nut] }, { name: "진", recipes: [plain, egg] }] };
  const left = (d: string[]) => withoutDisliked(bar, d).ready.map(r => r.id);
  assert.deepEqual(left([]), [1, 2, 3, 4]);
  assert.deepEqual(left(["견과류"]), [2, 3, 4]);
  assert.deepEqual(left(["계란 흰자", "고수"]), [1, 4]);
  assert.deepEqual(withoutDisliked(bar, ["견과류", "계란 흰자"]).oneMore.map(g => [g.name, g.recipes.map(r => r.id)]), [["진", [4]]]);
  assert.deepEqual(Object.keys(DISLIKES), ["민트", "오이", "계란 흰자", "시나몬", "고수", "올리브", "견과류", "유제품", "코코넛", "밀"]);
});

test("추천 가능한 수는 하이볼 전용과 비슷한 술로 만드는 잔을 빼고 알코올 선택에 맞춘다", () => {
  const bar = { ingredients: [], owned: [], bottles: [], oneMore: [], ready: [recipe(1, []), recipe(2, [], { recommendable: false, highball: true }), recipe(3, [], { abvPercent: 0 }), recipe(4, [], { swaps: [{ need: "버번 위스키", use: "위스키" }] })] };
  assert.equal(recommendableCount(bar, false), 1);
  assert.equal(recommendableCount(bar, true), 1);
  assert.equal(recommendableCount(bar, false, [1]), 0);
  assert.equal(recommendableCount(bar, true, [1]), 1);
});

test("알레르기 표시는 술 표시를 빼고 선택 재료까지 모은다", () => {
  const ing = (allergenTags: string[], optional = false) => ({ id: 1, name: "x", amountText: "1", optional, allergenTags });
  assert.deepEqual(allergens(recipe(1, [], { ingredients: [ing(["ALCOHOL", "NUT"]), ing(["EGG"], true), ing(["NUT"])] })), ["견과류", "계란"]);
  assert.deepEqual(allergens(recipe(1, [], { ingredients: [ing(["ALCOHOL"])] })), []);
  assert.deepEqual(allergens(recipe(1, [], { ingredients: [ing(["ALCOHOL", "WHEAT", "UNVERIFIED"])] })), ["밀", "성분 미확인"]);
});
