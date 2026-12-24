import { test } from "node:test";
import assert from "node:assert/strict";
import { allergens, byTaste, cleanName, DISLIKES, gainOf, ghosts, itemCount, kindsFor, matchesTaste, missingKinds, optionsFor, recommendableCount, SECTIONS, TASTES, withoutDisliked, type BarRecipe, type Taste } from "./homebar";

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
  const ing = (name: string, allergenTags: string[], optional = false, id = 1) => ({ id, name, amountText: "1", optional, allergenTags });
  const nut = recipe(1, [], { ingredients: [ing("오르지 시럽", ["NUT"])] });
  const egg = recipe(2, [], { ingredients: [ing("계란 노른자", ["EGG"], true)] });
  const named = recipe(3, [], { ingredients: [ing("고수 잎", [])] });
  const plain = recipe(4, [], { ingredients: [ing("진", ["ALCOHOL"])] });
  const bar = { ingredients: [], owned: [], bottles: [], ready: [nut, egg, named, plain], oneMore: [{ name: "오르지 시럽", options: [{ id: 1, name: "오르지 시럽" }], recipes: [nut] }, { name: "진", options: [{ id: 1, name: "진" }, { id: 9, name: "올드 톰 진" }], recipes: [plain, egg] }] };
  const left = (d: string[]) => withoutDisliked(bar, d).ready.map(r => r.id);
  assert.deepEqual(left([]), [1, 2, 3, 4]);
  assert.deepEqual(left(["견과류"]), [2, 3, 4]);
  assert.deepEqual(left(["계란 흰자", "고수"]), [1, 4]);
  assert.deepEqual(withoutDisliked(bar, ["견과류", "계란 흰자"]).oneMore.map(g => [g.name, g.recipes.map(r => r.id)]), [["진", [4]]]);
  // 남은 레시피에 없는 재료는 고르게 하지 않는다.
  assert.deepEqual(withoutDisliked(bar, []).oneMore[1].options.map(o => o.id), [1]);
  assert.deepEqual(Object.keys(DISLIKES), ["민트", "오이", "계란 흰자", "시나몬", "고수", "올리브", "견과류", "유제품", "코코넛"]);
});

test("하나만 더: 종류가 있으면 상표를 빼고, 상표뿐이면 상표를 보여 준다", () => {
  const names = (...n: string[]) => missingKinds({ name: "위스키", recipes: [], options: n.map((name, id) => ({ id, name })) }).map(o => o.name);
  assert.deepEqual(names("듀어스", "버번 위스키", "위스키"), ["버번 위스키", "위스키"]);
  assert.deepEqual(names("깔루아"), ["깔루아"]);
});

test("흐린 병: 느는 잔이 많은 것부터, 흔한 재료로 채우고, 방금 넣은 것은 빼며, 있던 자리는 지킨다", () => {
  const ing = (id: number, name: string) => ({ id, name, amountText: "1", optional: false, allergenTags: [] });
  const ingredients = [{ id: 1, name: "콜라", category: "MIXER" }, { id: 2, name: "버번 위스키", category: "SPIRIT" }, { id: 3, name: "스카치 위스키", category: "SPIRIT" }, { id: 4, name: "진", category: "SPIRIT" }];
  const bourbon = recipe(1, [], { ingredients: [ing(2, "버번 위스키")] }), scotch = recipe(2, [], { ingredients: [ing(3, "스카치 위스키")] });
  const bar = { ingredients, owned: [], bottles: [], ready: [], oneMore: [
    { name: "위스키", options: [{ id: 2, name: "버번 위스키" }, { id: 3, name: "스카치 위스키" }], recipes: [bourbon, scotch] },
    { name: "콜라", options: [{ id: 1, name: "콜라" }], recipes: [recipe(3, [], { ingredients: [ing(1, "콜라")] })] }] };
  assert.deepEqual(ghosts(bar, []).map(g => [g.name, g.kinds.length, g.recipes.length]), [["위스키", 2, 2], ["콜라", 1, 1], ["진", 1, 0]]);
  assert.deepEqual(ghosts(bar, [2]).map(g => g.name), ["콜라", "진"]);
  assert.deepEqual(ghosts(bar, [], ["진", "콜라"]).map(g => g.name), ["진", "콜라", "위스키"]);
  assert.deepEqual(gainOf(bar, 2).map(r => r.id), [1]);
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
});
