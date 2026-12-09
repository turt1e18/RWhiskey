import test from "node:test";
import assert from "node:assert/strict";
import type { ListItem } from "@/api/wikiAdminApi";
import { emptyForm, fromArticle } from "./editor";
import { applyImport, importAiPrompt, IMPORT_TEMPLATE, splitFrontMatter, toImportMd, type ImportContext, type ImportResult } from "./importMd";

const item = (id: number, slug: string, titleKo: string, status: ListItem["status"] = "PUBLISHED"): ListItem =>
  ({ id, slug, status, titleKo, categoryCode: "cask", hasUnpublishedChanges: false, draftUpdatedAt: "" });
const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
  items: [item(1, "maturation-cask", "숙성 캐스크"), item(2, "cask-finishing", "캐스크 피니싱"), item(3, "old", "옛 문서", "ARCHIVED")],
  categories: [{ code: "cask", name: "캐스크·숙성" }, { code: "basics", name: "위스키 기초" }], selfId: null, isNew: true, ...over,
});
const texts = (r: ImportResult) => r.warnings.map((w) => w.text);

const EXAMPLE = `---
slug: sherry-cask
type: TERM                  # 용어
category: cask
titleKo: 셰리 캐스크
titleEn: Sherry Cask
aliases: [셰리통, 셰리 오크]
summary: 셰리 와인을 담았던 오크통.
seoDescription: 셰리 캐스크 정리
related: [maturation-cask, cask-finishing, peat]
cta: WHISKY_RECOMMEND
sources:
  - title: Sherry wine regulations
    publisher: Consejo Regulador
    kind: ASSOCIATION
    url: https://www.sherry.wine/#rules
    checkedAt: 2026-12-08
  - title: "The Scotch Whisky Regulations 2009"
    publisher: UK Government
    kind: LAW
    url: https://www.legislation.gov.uk/uksi/2009/2890
    checkedAt: 2026-12-08
---

## 정의

셰리 캐스크는 오크통이다.[^1]
`;

test("U-1 예시 파일: 모든 칸, 출처 2건, 관련 2건, 없는 관련 문서 경고", () => {
  const r = applyImport(emptyForm(), EXAMPLE, ctx());
  const f = r.form;
  assert.equal(f.slug, "sherry-cask");
  assert.equal(f.type, "TERM");
  assert.equal(f.categoryCode, "cask");
  assert.equal(f.titleKo, "셰리 캐스크");
  assert.equal(f.titleEn, "Sherry Cask");
  assert.deepEqual(f.aliases, ["셰리통", "셰리 오크"]);
  assert.equal(f.summary, "셰리 와인을 담았던 오크통.");
  assert.equal(f.ctaCode, "WHISKY_RECOMMEND");
  assert.deepEqual(f.related, [{ articleId: 1, note: "" }, { articleId: 2, note: "" }]);
  assert.equal(f.sources.length, 2);
  assert.deepEqual(f.sources[0], { title: "Sherry wine regulations", publisher: "Consejo Regulador", kind: "ASSOCIATION", url: "https://www.sherry.wine/#rules", checkedAt: "2026-12-08" });
  assert.equal(f.sources[1].title, "The Scotch Whisky Regulations 2009");
  assert.equal(f.bodyMd, "## 정의\n\n셰리 캐스크는 오크통이다.[^1]");
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].text, /^관련 문서 'peat': 없는 문서라 빼 두었어요/);
  assert.ok(r.filled.includes("관련 문서 2건 (숙성 캐스크, 캐스크 피니싱)"));
});

test("U-2 머리말 없음: 첫 줄 # 제목은 제목으로, 본문에서 뺌 (CRLF·BOM도)", () => {
  const r = applyImport(emptyForm(), "﻿# 피트\r\n\r\n## 정의\r\n이탄", ctx());
  assert.equal(r.form.titleKo, "피트");
  assert.equal(r.form.bodyMd, "## 정의\n이탄");
  assert.deepEqual(r.warnings, []);
});

test("U-3 잘못된 값은 비우거나 그대로 두고 각각 경고, 모르는 항목 경고", () => {
  const r = applyImport(emptyForm(), `---
type: 사전
category: nowhere
author: me
reviewedAt: 2026-13-01
sources:
  - title: A
    kind: BLOG
    url: ftp://x
    checkedAt: 어제
  - just text
---
본문`, ctx());
  assert.equal(r.form.type, "TERM");
  assert.equal(r.form.categoryCode, "");
  assert.equal(r.form.reviewedAt, "");
  assert.deepEqual(r.form.sources, [{ title: "A", publisher: "", url: "", kind: "", checkedAt: "" }], "종류는 추측하지 않음");
  for (const w of ["읽지 않은 항목: author", "유형 '사전'", "분야 'nowhere'", "최종 검토일 '2026-13-01'", "종류 'BLOG'", "http(s)로 시작하지 않아", "확인일 '어제'", "파일의 출처 2번째 항목: title"]) {
    assert.ok(texts(r).some((x) => x.includes(w)), w);
  }
});

test("U-4 새 문서: 이미 있는 주소·형식이 틀린 주소는 비우고 경고", () => {
  const dup = applyImport(emptyForm(), "---\nslug: maturation-cask\n---\n", ctx());
  assert.equal(dup.form.slug, "");
  assert.match(dup.warnings[0].text, /이미 있는 문서/);
  const bad = applyImport(emptyForm(), "---\nslug: Sherry Cask\n---\n", ctx());
  assert.equal(bad.form.slug, "");
  assert.match(bad.warnings[0].text, /영문 소문자/);
});

test("U-5 기존 문서: 주소는 유지하고 안내, 파일에 없는 항목은 현재 값 유지, 자기 자신·보관 문서 관련 제외", () => {
  const current = { ...emptyForm(), slug: "maturation-cask", titleKo: "숙성 캐스크", summary: "기존 요약", bodyMd: "기존 본문" };
  const r = applyImport(current, "---\nslug: other\ntitleKo: 새 제목\nrelated: [maturation-cask, old, cask-finishing]\n---\n", ctx({ isNew: false, selfId: 1 }));
  assert.equal(r.form.slug, "maturation-cask");
  assert.equal(r.form.titleKo, "새 제목");
  assert.equal(r.form.summary, "기존 요약");
  assert.equal(r.form.bodyMd, "기존 본문");
  assert.deepEqual(r.form.related, [{ articleId: 2, note: "" }]);
  assert.ok(texts(r).some((w) => w.startsWith("주소(슬러그)는 바꾸지 않았어요")));
  assert.ok(texts(r).some((w) => w.includes("자신")) && texts(r).some((w) => w.includes("보관된")));
});

test("U-6 따옴표·주석·분야 이름·유형 한글·글자 수 초과·그림", () => {
  const r = applyImport(emptyForm(), `---
titleKo: '피트 # 아님'   # 주석
category: 위스키 기초
type: 가이드
summary: ${"가".repeat(310)}
aliases:
  - 이탄
  - 이탄
---
![통](cask.jpg) 본문`, ctx());
  assert.equal(r.form.titleKo, "피트 # 아님");
  assert.equal(r.form.categoryCode, "basics");
  assert.equal(r.form.type, "GUIDE");
  assert.equal(r.form.summary.length, 300);
  assert.deepEqual(r.form.aliases, ["이탄"]);
  assert.ok(texts(r).some((w) => w.startsWith("요약: 300자")));
  assert.ok(texts(r).some((w) => w.includes("그림 1개")));
});

test("U-7 닫는 --- 없음: 전체를 본문으로, 경고", () => {
  const { meta, body, problems } = splitFrontMatter("---\ntitleKo: x\n본문");
  assert.deepEqual(meta, {});
  assert.equal(body, "---\ntitleKo: x\n본문");
  assert.equal(problems.length, 1);
  const r = applyImport(fromArticle({ id: 1, slug: "a", status: "DRAFT", version: 1, type: "TERM", categoryCode: "", titleKo: "", bodyMd: "", sources: [], related: [], draftUpdatedAt: "", hasUnpublishedChanges: false, aliases: [], redirects: [], revisions: [], unpublishedLinks: [], linkedFrom: [], pendingRequests: [] }), "---\ntitleKo: x\n본문", ctx({ isNew: false }));
  assert.equal(r.form.bodyMd, "---\ntitleKo: x\n본문");
  assert.match(r.warnings[0].text, /닫는 ---/);
});

test("U-8 화면의 형식 예시는 경고 없이 읽힘", () => {
  const r = applyImport(emptyForm(), IMPORT_TEMPLATE, ctx());
  assert.deepEqual(r.warnings, []);
  assert.equal(r.form.slug, "sherry-cask");
  assert.equal(r.form.sources[0].kind, "ASSOCIATION");
  assert.equal(r.form.ctaText, "셰리 캐스크 위스키를 추천받아 보세요");
});

test("U-9 초안인 관련 문서는 넣되 공개 뒤에 보인다고 알림, 분야 경고에 쓸 수 있는 코드", () => {
  const r = applyImport(emptyForm(), "---\nrelated: [draft-doc]\ncategory: x\n---\n", ctx({ items: [item(9, "draft-doc", "초안 문서", "DRAFT")] }));
  assert.deepEqual(r.form.related, [{ articleId: 9, note: "" }]);
  assert.ok(texts(r).some((w) => w.includes("아직 초안")));
  assert.ok(texts(r).some((w) => w.includes("cask(캐스크·숙성), basics(위스키 기초)")));
});

test("U-10 고칠 칸이 있는 경고는 그 칸 id를, 없는 경고는 id 없이", () => {
  const r = applyImport(emptyForm(), "---\nauthor: me\ncategory: x\nrelated: [nope]\nsources:\n  - title: A\n    kind: BLOG\n---\n![a](b.png)", ctx());
  const field = (part: string) => r.warnings.find((w) => w.text.includes(part))?.field;
  assert.equal(field("분야 'x'"), "wk-cat");
  assert.equal(field("종류 'BLOG'"), "wk-src-0-kind");
  assert.equal(field("관련 문서 'nope'"), "wk-rel-find");
  assert.equal(field("그림 1개"), "wk-md");
  assert.ok(r.warnings.some((w) => w.text.startsWith("읽지 않은 항목") && w.field === undefined));
});

test("U-11 출처 번호는 편집기 번호와 같게: 파일에서 뺀 항목이 있어도 어긋나지 않음", () => {
  const r = applyImport(emptyForm(), "---\nsources:\n  - just text\n  - title: B\n    url: https://b.example/\n---\n", ctx());
  assert.equal(r.form.sources.length, 1);
  assert.ok(r.warnings.some((w) => w.text.startsWith("파일의 출처 1번째 항목") && w.field === "wk-sources"));
  assert.ok(r.warnings.some((w) => w.text.startsWith("출처 1: 종류가 없어요") && w.field === "wk-src-0-kind"));
});

test("U-12 관련 문서는 8건까지, 넘는 것은 경고", () => {
  const items = Array.from({ length: 9 }, (_, i) => item(i + 1, `d${i + 1}`, `문서 ${i + 1}`));
  const r = applyImport(emptyForm(), `---\nrelated: [${items.map((x) => x.slug).join(", ")}]\n---\n`, ctx({ items }));
  assert.equal(r.form.related.length, 8);
  assert.ok(texts(r).some((w) => w.includes("8건까지") && w.includes("d9")));
});

test("U-13 내려받기 → 다시 불러오기: 형식에 있는 항목은 그대로, 까다로운 값도 유지, 경고 없음", () => {
  const items = [item(1, "maturation-cask", "숙성 캐스크"), item(2, "cask-finishing", "캐스크 피니싱")];
  const f = {
    ...emptyForm(), slug: "sherry-cask", type: "GUIDE" as const, categoryCode: "cask", titleKo: "셰리 # 캐스크", titleEn: "'Sherry' Cask",
    aliases: ["셰리통, 오크", "abv: 40", "[버트]"], summary: '"올로로소" 셰리를 담았던 통', seoDescription: "검색: 셰리", reviewedAt: "2026-12-09",
    related: [{ articleId: 2, note: "" }, { articleId: 1, note: "" }], ctaCode: "WHISKY_RECOMMEND", ctaText: "추천받기 #1",
    sources: [{ title: "Regs: 2009", publisher: "UK Gov", kind: "LAW", url: "https://www.sherry.wine/#rules", checkedAt: "2026-12-09" },
      { title: "책", publisher: "", kind: "", url: "", checkedAt: "" }],
    bodyMd: "# 본문 첫 줄\n\n## 정의\n\n**셰리 캐스크**는 통이다.[^1]\n\n[^1]: 각주",
  };
  const r = applyImport(emptyForm(), toImportMd(f, items), ctx({ items }));
  assert.deepEqual(texts(r), ["출처 2: 종류가 없어요. 출처 2의 ‘종류’에서 고르세요."], "종류 없는 출처 안내만");
  assert.deepEqual({ ...r.form, figures: f.figures }, f);
});

test("U-14 빈 항목은 줄을 쓰지 않고, 다시 불러와도 경고 없음", () => {
  const f = { ...emptyForm(), titleKo: "", bodyMd: "# 제목처럼 보이는 줄\n본문" };
  const md = toImportMd(f, []);
  for (const k of ["slug:", "aliases", "summary", "related", "cta", "sources", "reviewedAt"]) assert.ok(!md.includes(k), k);
  const r = applyImport(emptyForm(), md, ctx());
  assert.deepEqual(texts(r), []);
  assert.equal(r.form.titleKo, "", "본문 첫 # 줄을 제목으로 가져가지 않음");
  assert.equal(r.form.bodyMd, f.bodyMd);
});

test("U-15 AI 안내문: 형식·분야 코드(이름)·지어내지 말 것", () => {
  const p = importAiPrompt([{ code: "cask", name: "캐스크·숙성" }]);
  assert.ok(p.includes(IMPORT_TEMPLATE) && p.includes("cask(캐스크·숙성)") && p.includes("지어내지"));
  for (const w of ["맨 첫 줄은 ---", "예시 값", "reviewedAt·checkedAt", "직접 열어 본 페이지", "출처 확인 필요"]) assert.ok(p.includes(w), w);
});

test("U-16 AI 답이 ``` 울타리로 감싸져 있어도 머리말을 읽음, 머리말 없는 코드 블록 본문은 그대로", () => {
  const r = applyImport(emptyForm(), "```markdown\n---\ntitleKo: 울타리\n---\n본문\n```\n", ctx());
  assert.equal(r.form.titleKo, "울타리");
  assert.equal(r.form.bodyMd, "본문");
  const code = applyImport(emptyForm(), "```js\nconst a = 1;\n```", ctx());
  assert.equal(code.form.bodyMd, "```js\nconst a = 1;\n```");
});
