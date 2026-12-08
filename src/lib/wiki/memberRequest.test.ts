import test from "node:test";
import assert from "node:assert/strict";
import { ApiResponseError } from "@/api/apiClient";
import { emptyRequest, forgetRequest, keepRequest, keptRequest, requestFailure, requestIssues, toInput, urlOk } from "./memberRequest";

test("M-1 only the problem is required; limits and links follow the BE", () => {
  assert.ok(requestIssues(emptyRequest()).problem?.includes("10자 이상"));
  assert.deepEqual(requestIssues({ ...emptyRequest(), problem: "  열 글자가 되는 설명  " }), {});
  assert.ok(requestIssues({ ...emptyRequest(), problem: "😀".repeat(10) }).problem === undefined); // code points, like the BE
  assert.ok(requestIssues({ ...emptyRequest(), problem: "열 글자가 되는 설명", currentText: "가".repeat(1001) }).currentText);
  for (const bad of ["ftp://a.b", "javascript:alert(1)", "https://u:p@a.b", "a.b", "https://"]) assert.equal(urlOk(bad), false, bad);
  assert.ok(urlOk("https://example.org/x?y=1") && urlOk(""));
  assert.deepEqual(toInput("peat", { ...emptyRequest(), problem: " 열 글자가 되는 설명 ", sectionAnchor: "정의", sourceUrl: " " }),
    { slug: "peat", problem: "열 글자가 되는 설명", sectionAnchor: "정의", currentText: undefined, suggestion: undefined, sourceUrl: undefined });
});

test("M-2 BE errors become one sentence, pointing at the field when there is one", () => {
  const f = (s: number, d: unknown) => requestFailure(new ApiResponseError(s, d, ""));
  assert.equal(f(400, { code: "REQUEST_PERSONAL_DATA", field: "suggestion" }).field, "suggestion");
  assert.match(f(400, { code: "REQUEST_PERSONAL_DATA", field: "suggestion" }).message, /이렇게 고치면 좋겠어요/);
  assert.ok(f(409, { code: "REQUEST_PENDING" }).pending);
  assert.match(f(429, { code: "RATE_LIMITED" }).message, /오늘/);
  assert.ok(f(401, {}).authLost);
  assert.ok(f(403, { message: "보안 확인 정보가 만료됐어요. 새로고침한 뒤 다시 시도해 주세요." }).csrf);
  assert.match(requestFailure(new Error("x")).message, /그대로/);
  const mem = new Map<string, string>();
  const s = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  keepRequest(s, "peat", { ...emptyRequest(), problem: "보관" });
  assert.equal(keptRequest(s, "peat")?.problem, "보관");
  assert.equal(keptRequest(s, "other"), null);
  forgetRequest(s, "peat");
  assert.equal(keptRequest(s, "peat"), null);
});
