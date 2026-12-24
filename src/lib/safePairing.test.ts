import { test } from "node:test";
import assert from "node:assert/strict";
import { safePairing } from "./safePairing";

test("못 먹는 것이 든 안주만 빼고, 문장은 통째로 본다", () => {
  assert.equal(safePairing("올리브, 견과류", []), "올리브, 견과류");
  assert.equal(safePairing("올리브, 견과류", ["견과류"]), "올리브");
  assert.equal(safePairing("올리브, 견과류", ["견과류", "올리브"]), "");
  assert.equal(safePairing("가벼운 샐러드, 치즈", ["유제품"]), "가벼운 샐러드");
  assert.equal(safePairing("햄버거, 피자", [" 우유 "]), "햄버거");
  assert.equal(safePairing("타코, 매콤한 요리", ["고수"]), "매콤한 요리");
  assert.equal(safePairing("새우 요리, 라임 곁들인 안주", ["새우", ""]), "라임 곁들인 안주");
  assert.equal(safePairing("치즈와 함께, 천천히 드세요.", ["유제품"]), "");
  assert.equal(safePairing(null, ["견과류"]), "");
  assert.equal(safePairing("튀김, 치즈", ["밀"]), "치즈");
  assert.equal(safePairing("튀김, 치즈", ["메밀"]), "튀김, 치즈");
});
