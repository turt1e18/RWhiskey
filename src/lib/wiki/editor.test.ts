import test from "node:test";
import assert from "node:assert/strict";
import { ApiResponseError } from "@/api/apiClient";
import type { AdminArticle } from "@/api/wikiAdminApi";
import { emptyForm, errorText, fromArticle, isCsrfExpired, persist, publishChecks, slugFromEnglish, sourceGaps, sourceWarnings, stash, unstash, dropStash, type EditorForm } from "./editor";
import { requestLabel, sectionOf } from "./requests";

const article = (over: Partial<AdminArticle> = {}): AdminArticle => ({
  id: 7, slug: "peat", status: "PUBLISHED", version: 3, type: "TERM", categoryCode: "tasting", titleKo: "피트", titleEn: null, summary: "연기 향",
  bodyMd: "## 정의\n본문", seoDescription: null, sources: [{ title: "법령", kind: "LAW" }], related: [], ctaCode: null, ctaText: null,
  featuredRank: null, reviewedAt: null, firstPublishedAt: "2026-12-06T00:00:00Z", draftUpdatedAt: "2026-12-07T00:00:00Z", published: { revNo: 1, reason: "첫 공개", createdAt: "" },
  hasUnpublishedChanges: false, aliases: ["이탄"], redirects: [], revisions: [], unpublishedLinks: [], linkedFrom: [], pendingRequests: [], ...over,
});

function fakeApi() {
  const calls: string[] = [];
  let v = 3;
  const next = (what: string) => { calls.push(`${what}@${v}`); v += 1; return Promise.resolve(article({ version: v })); };
  return {
    calls,
    api: {
      create: () => { calls.push("create"); v = 1; return Promise.resolve(article({ id: 9, version: 1 })); },
      save: (_: number, b: { version: number }) => { assert.equal(b.version, v); return next("save"); },
      aliases: (_: number, version: number) => { assert.equal(version, v); return next("aliases"); },
      slug: (_: number, version: number) => { assert.equal(version, v); return next("slug"); },
    },
  };
}

test("U-1 persist sends only what changed, in order, chaining versions", async () => {
  const a = article();
  const saved = fromArticle(a);
  let f = fakeApi();
  await persist(f.api, { article: a, form: saved }, { ...saved });
  assert.deepEqual(f.calls, []); // nothing changed → no write
  f = fakeApi();
  const done = await persist(f.api, { article: a, form: saved }, { ...saved, summary: "바뀐 요약", aliases: ["이탄", "피티드"], slug: "peat-smoke" });
  assert.deepEqual(f.calls, ["save@3", "aliases@4", "slug@5"]);
  assert.equal(done.version, 6);
  f = fakeApi();
  await persist(f.api, { article: a, form: saved }, { ...saved, aliases: ["이탄 "] }); // trimmed equals saved
  assert.deepEqual(f.calls, []);
  f = fakeApi();
  await persist(f.api, null, { ...emptyForm(), slug: "new-doc", titleKo: "새", aliases: ["새것"] });
  assert.deepEqual(f.calls, ["create", "aliases@1"]);
});

test("U-2 publish checks follow the form and the public slug list", () => {
  const ok: EditorForm = { ...emptyForm(), slug: "sherry-cask", titleKo: "셰리 캐스크", categoryCode: "cask", summary: "요약", bodyMd: "[피트](/wiki/peat) [자기](/wiki/sherry-cask#정의)",
    sources: [{ title: "법령", publisher: "", url: "", kind: "LAW", checkedAt: "" }] };
  assert.ok(publishChecks(ok, new Set(["peat"])).every((c) => c.ok));
  const bad = publishChecks({ ...ok, slug: "Bad Slug", categoryCode: "", summary: " ", sources: [{ ...ok.sources[0], title: "" }], bodyMd: "[x](/wiki/draft-doc) [y](/wiki/peat)" }, new Set(["peat"]));
  assert.deepEqual(bad.filter((c) => !c.ok).map((c) => c.label), ["분야", "주소(슬러그) 형식", "요약", "출처 0건", "공개되지 않은 문서로 가는 링크 1개 (draft-doc)"]);
  assert.equal(slugFromEnglish(" Sherry Cask (Oloroso) "), "sherry-cask-oloroso");
});

test("U-3 stashed input is per article and survives only valid shapes; errors read as Korean", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  const f = { ...emptyForm(), titleKo: "보관할 입력" };
  assert.ok(stash(store, 7, f));
  assert.equal(unstash(store, 8), null);
  assert.equal(unstash(store, 7)?.titleKo, "보관할 입력");
  mem.set("rw-wiki-admin-input:new", "{\"x\":1}");
  assert.equal(unstash(store, "new"), null);
  dropStash(store, 7);
  assert.equal(unstash(store, 7), null);
  assert.equal(errorText(new ApiResponseError(409, { code: "WIKI_ALIAS_TAKEN", article: { titleKo: "싱글 몰트" } }, "")), "‘싱글 몰트’ 문서가 이미 쓰는 제목·별칭·주소예요.");
  assert.equal(errorText(new ApiResponseError(422, { code: "PUBLISH_REQUIREMENTS", missing: ["summary", "sources"] }, "")), "공개하려면 채워야 해요: 요약, 출처.");
  assert.match(errorText(new ApiResponseError(500, {}, "")), /500/);
  assert.match(errorText(new Error("offline")), /연결/);
});

test("U-3b request labels and section lookup", () => {
  assert.equal(requestLabel("ACCEPTED"), "수락 · 반영 대기");
  assert.equal(requestLabel("PARTIALLY_ACCEPTED", 3), "반영됨 · 개정판 3");
  const md = "## 정의\n첫 단락\n### 하위\n하위 내용\n## 다른 절\n끝";
  assert.deepEqual(sectionOf(md, "정의"), { text: "## 정의\n첫 단락\n### 하위\n하위 내용", found: true });
  assert.equal(sectionOf(md, "없는-절").found, false);
});

test("U-4 failing checks point at a field; source gaps warn without blocking; CSRF denial is not a role error", () => {
  const f: EditorForm = { ...emptyForm(), slug: "x", titleKo: "x", categoryCode: "", summary: "",
    sources: [{ title: "법령", publisher: "", url: "", kind: "LAW", checkedAt: "" }, { title: "책", publisher: "", url: "https://a.b", kind: "MEDIA", checkedAt: "2026-12-01" }, { title: "", publisher: "", url: "", kind: "LAW", checkedAt: "" }] };
  assert.deepEqual(publishChecks(f, new Set()).filter((c) => !c.ok).map((c) => c.field), ["wk-cat", "wk-summary", "wk-md"]);
  assert.deepEqual(sourceWarnings(f), [{ text: "출처 1에 주소·확인일이 없어요", n: 1, field: "wk-src-0-url" }]);
  assert.equal(sourceWarnings({ ...f, sources: [{ ...f.sources[0], url: "https://a.b" }] })[0].field, "wk-src-0-date");
  assert.ok(publishChecks(f, new Set()).find((c) => c.field === "wk-sources")?.ok); // warnings do not fail the source check
  const csrf = new ApiResponseError(403, { message: "보안 확인 정보가 만료됐어요. 새로고침한 뒤 다시 시도해 주세요." }, "");
  assert.ok(isCsrfExpired(csrf));
  assert.ok(!isCsrfExpired(new ApiResponseError(403, { message: "권한이 없습니다." }, "")));
  assert.match(errorText(csrf), /다시 눌러/);
  assert.equal(errorText(new ApiResponseError(403, {}, "")), "운영자 권한이 없어요.");
  assert.match(errorText(new ApiResponseError(401, {}, "")), /로그인이 끝나/);
});

test("출처 빈칸 문구: 종류가 비면 '종류가', 받침 있는 낱말로 끝나면 '이'", () => {
  const s = { title: "책", publisher: "", url: "", kind: "", checkedAt: "" };
  assert.equal(sourceGaps(s), "주소·확인일·종류가");
  assert.equal(sourceGaps({ ...s, kind: "MEDIA" }), "주소·확인일이");
  assert.equal(sourceGaps({ ...s, url: "https://a.b", checkedAt: "2026-12-09" }), "종류가");
  assert.equal(sourceGaps({ ...s, url: "https://a.b", checkedAt: "2026-12-09", kind: "LAW" }), "");
  assert.deepEqual(sourceWarnings({ ...emptyForm(), sources: [{ ...s, url: "https://a.b", checkedAt: "2026-12-09" }] }), [{ text: "출처 1에 종류가 없어요", n: 1, field: "wk-src-0-kind" }]);
});
