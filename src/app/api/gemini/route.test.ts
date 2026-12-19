import { test } from "node:test";
import assert from "node:assert/strict";

process.env.API_BASE_URL = "http://be.test";
process.env.GEMINI_API_KEY = "test";
process.env.COCKTAIL_CATALOG_ENABLED = "true";
const { POST } = await import("./route");

const LEASE = "11111111-2222-3333-4444-555555555555";
const candidate = { id: 3, nameKo: "다이키리", baseSpirit: "럼", abvPercent: 22, carbonated: false, tasteTags: ["SOUR"] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** BE와 Gemini를 대역으로 두고, 무엇을 불렀는지 돌려준다. */
async function order(data: Record<string, unknown>, candidates: () => Response) {
  const calls = { ai: 0, refund: 0, sent: [] as Record<string, unknown>[] };
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes("googleapis")) { calls.ai++; return json({ candidates: [{ content: { parts: [{ text: '{"cocktailId":3}' }] } }] }); }
    if (url.endsWith("/admission")) return json({ leaseToken: LEASE });
    if (url.includes("/admission/")) { if (url.includes("refund=true")) calls.refund++; return new Response(null, { status: 204 }); }
    if (url.endsWith("/candidates")) { calls.sent.push(JSON.parse(String(init?.body))); return candidates(); }
    return json({ id: 3, nameKo: "다이키리", baseSpirit: "럼", abv: "약 22%", checkList: ["화이트 럼 45ml"], method: ["섞는다"] });
  };
  try {
    const res = await POST(new Request("http://fe.test/api/gemini", {
      method: "POST", headers: { "Content-Type": "application/json", origin: "http://fe.test", host: "fe.test", cookie: "s=1" },
      body: JSON.stringify({ type: 1, data: { experienceLevel: "home_bar", isNonAlcoholic: false, preferredTaste: [], carbonation: null, dislikes: [], currentMood: "", baseSpirit: "상관없음", ...data } }),
    }));
    return { status: res.status, body: await res.json(), calls };
  } finally { globalThis.fetch = original; }
}
const found = (list: unknown[]) => () => json({ candidates: list, relaxed: [], unverifiedDislikes: [] });

test("내 홈바 재료로만: 후보가 있으면 그 안에서 고른다", async () => {
  const r = await order({ homeBarOnly: true }, found([candidate]));
  assert.deepEqual([r.status, r.body.cocktailId, r.calls.ai, r.calls.refund], [200, 3, 1, 0]);
  assert.equal(r.calls.sent[0].homeBarOnly, true);
});

test("내 홈바 재료로만: 후보가 없거나 조회에 실패하면 AI를 부르지 않고 횟수를 되돌린다", async () => {
  for (const [data, reply, status, code] of [
    [{}, found([]), 409, "HOMEBAR_NO_MATCH"],
    [{ excludeIds: [3] }, found([]), 409, "NO_MORE_COCKTAILS"],
    [{}, () => json({}, 500), 503, "HOMEBAR_UNAVAILABLE"],
    [{}, () => json({}, 404), 503, "HOMEBAR_UNAVAILABLE"],
  ] as const) {
    const r = await order({ homeBarOnly: true, ...data }, reply);
    assert.deepEqual([r.status, r.body.code, r.calls.ai, r.calls.refund], [status, code, 0, 1], code);
  }
});

test("일반 추천은 후보가 없으면 지금처럼 자유 생성으로 이어진다", async () => {
  const r = await order({ experienceLevel: "beginner" }, found([]));
  assert.equal(r.calls.ai, 1);
  assert.equal(r.calls.sent[0].homeBarOnly, false);
});
