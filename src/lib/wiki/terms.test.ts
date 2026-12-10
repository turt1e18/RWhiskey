import test from "node:test";
import assert from "node:assert/strict";
import { fetchPublishedSlugs, splitMethod } from "./terms";

const all = new Set(["shake", "stir"]);
const words = (t: string, s: ReadonlySet<string>) => splitMethod(t, s).filter((p) => typeof p !== "string");

test("U-1 only published shake/stir words become links, once each", () => {
  assert.deepEqual(splitMethod("셰이커에 얼음을 넣고 10초 셰이크하세요.", all),
    ["셰이커에 얼음을 넣고 10초 ", { word: "셰이크", slug: "shake" }, "하세요."]);
  assert.deepEqual(words("마스터가 권하는 잔", all), []);
  assert.deepEqual(words("스터디 모임 레시피, 스터핑한 올리브", all), []);
  assert.deepEqual(words("가볍게 스터합니다.", all), [{ word: "스터", slug: "stir" }]);
  assert.deepEqual(words("20초 스터", all), [{ word: "스터", slug: "stir" }]);
  assert.deepEqual(words("스터한 뒤 다시 스터", all), [{ word: "스터", slug: "stir" }]);
  assert.deepEqual(words("쉐이크 후 스터", all), [{ word: "쉐이크", slug: "shake" }, { word: "스터", slug: "stir" }]);
  assert.deepEqual(words("셰이크 후 스터", new Set(["stir"])), [{ word: "스터", slug: "stir" }]);
  assert.deepEqual(splitMethod("잔에 붓기", new Set()), ["잔에 붓기"]);
  assert.equal(splitMethod("셰이크하고 스터", all).map((p) => (typeof p === "string" ? p : p.word)).join(""), "셰이크하고 스터");
});

test("U-2 a missing or failing slug list means no links", async () => {
  const res = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  assert.deepEqual([...await fetchPublishedSlugs(res(200, { items: [{ slug: "shake", updatedAt: "x" }] }), "")], ["shake"]);
  assert.equal((await fetchPublishedSlugs(res(404, { code: "WIKI_DISABLED" }), "")).size, 0);
  assert.equal((await fetchPublishedSlugs((async () => { throw new Error("down"); }) as unknown as typeof fetch, "")).size, 0);
  assert.equal((await fetchPublishedSlugs(res(200, {}), "")).size, 0);
});
