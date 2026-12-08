// W11 그림 (TEST_PLAN-WIKI-W11 F-3). 플래그를 켠 채로 모듈을 불러온다(파일마다 따로 도는 프로세스).
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdminArticle } from "@/api/wikiAdminApi";

process.env.NEXT_PUBLIC_WIKI_FIGURES_ENABLED = "true";
const { renderWikiMarkdown } = await import("@/components/wiki/WikiMarkdown");
const { WikiFigure } = await import("@/components/wiki/WikiFigure");
const { creditLine, figureProblems, previewFigures, visibleFigures, emptyFigure } = await import("./figures");
const { emptyForm, errorText, fromArticle, persist, publishChecks, toDraft } = await import("./editor");
const { ApiResponseError } = await import("@/api/apiClient");

const fig = { src: "/wiki-assets/cask-sizes.svg", width: 340, height: 196, section: "캐스크-크기", alt: "배럴 200L, 혹스헤드 250L, 버트 500L", caption: "스카치 기준", credit: null, license: "SELF" };

test("F-3 소제목 그림은 그 h2 바로 아래, lazy·async, 크기 칸이 먼저 잡힌다", () => {
  const out = renderToStaticMarkup(renderWikiMarkdown("## 정의\n맥아.\n\n## 캐스크 크기\n통마다 다르다.", [fig]).body);
  assert.match(out, /<h2 id="캐스크-크기">캐스크 크기<\/h2><figure tabindex="-1" class="wk-figure" style="max-width:510px">/);
  assert.ok(out.indexOf("<figure") > out.indexOf('id="캐스크-크기"') && out.indexOf("<figure") < out.indexOf("통마다"));
  assert.match(out, /aspect-ratio:340 \/ 196/);
  assert.match(out, /<img[^>]*width="340" height="196"[^>]*loading="lazy" decoding="async"/);
  assert.equal((out.match(/<figure/g) ?? []).length, 1);
});

test("F-3 figcaption은 설명 문구만, 저작 표기는 그 밖에, 불러오는 중 안내", () => {
  const out = renderToStaticMarkup(<WikiFigure f={fig} eager />);
  assert.match(out, /<figcaption class="wk-figure-caption">스카치 기준<\/figcaption><p class="wk-figure-credit">그림: 데일리 바텐더 자체 제작<\/p>/);
  assert.match(out, /loading="eager"/);
  assert.match(out, /aria-busy="true"/);
  assert.match(out, /그림 불러오는 중/);
  assert.equal(creditLine({ license: "CC0", credit: "홍길동" }), "그림: 홍길동 · CC0");
  assert.equal(visibleFigures([fig]).length, 1);
});

test("F-3 편집 점검은 그림마다 번호와 문제를 낸다", () => {
  const files = [{ file: "a.svg", format: "svg", width: 10, height: 5 }, { file: "b.png", format: "png", width: 20, height: 10 }];
  const toc = [{ id: "숙성", label: "숙성" }, { id: "숙성-2", label: "숙성" }, { id: "정의", label: "정의" }];
  const cards = [
    { ...emptyFigure(), file: "a.svg", section: "summary", alt: "", license: "SELF" as const },
    { ...emptyFigure(), file: "a.svg", section: "summary", alt: "x", license: "CC0" as const },
    { ...emptyFigure(), file: "gone.svg", section: "없음", alt: "x", license: "" as const },
    { ...emptyFigure(), section: "정의", alt: "x", license: "SELF" as const },
    { ...emptyFigure(), file: "b.png", section: "숙성-2", alt: "x", license: "SELF" as const },
  ].sort((a, b) => Number(a.file === "") - Number(b.file === ""));
  assert.deepEqual(figureProblems(cards, toc, files).map((p) => `${p.index}:${p.problem}`),
    ["1:alt", "2:duplicateFile", "2:duplicateSection", "2:credit", "3:file", "3:section", "3:license", "4:ambiguousSection", "5:fileMissing"]);
  const checks = publishChecks({ ...emptyForm(), figures: cards }, new Set(), toc, files).filter((c) => !c.ok).map((c) => c.label);
  assert.ok(checks.includes("그림 3: 위치(소제목) 확인 필요"), checks.join(" / "));
  assert.equal(previewFigures(cards, files).length, 3); // 목록에 없는 파일은 미리보기에서 빠짐
});

test("F-3 새 문서의 그림은 만들 때 한 번에 보내고, 오류는 한국어 한 문장", async () => {
  const calls: string[] = [];
  const article = { id: 9, version: 1, slug: "x", aliases: [], figures: [], sources: [], related: [], bodyMd: "", titleKo: "엑스" } as unknown as AdminArticle;
  const api = {
    create: async (b: { figures?: unknown[] }) => { calls.push(`create:${b.figures?.length}`); return article; },
    save: async (_: number, b: { figures?: unknown[]; version: number }) => { calls.push(`save:${b.figures?.length}@${b.version}`); return { ...article, version: 2 }; },
    aliases: async () => article, slug: async () => article,
  };
  const form = { ...emptyForm(), slug: "x", titleKo: "엑스", figures: [{ ...emptyFigure(), file: "a.svg", section: "summary", alt: " 설명 ", license: "SELF" as const }] };
  await persist(api, null, form);
  assert.deepEqual(calls, ["create:1"]);                                      // 한 번에 저장: 반쯤 저장된 새 문서가 남지 않음
  assert.equal(toDraft(form).figures?.[0].alt, "설명");
  assert.equal("figures" in toDraft(form, false), false);                    // 플래그 꺼짐: 보내지 않음 → BE가 기존 그림 유지
  assert.deepEqual(fromArticle({ ...article, figures: [{ file: "a.svg", section: "summary", width: 1, height: 1, alt: "y", license: "CC0", credit: "z" }] } as AdminArticle).figures,
    [{ file: "a.svg", section: "summary", alt: "y", caption: "", credit: "z", license: "CC0" }]);
  const err = (data: object, status = 400) => errorText(new ApiResponseError(status, data, ""));
  assert.match(err({ code: "FIGURE_LIST_UNAVAILABLE" }, 503), /그림 목록을 확인하지 못해.*입력은 그대로.*저장을 다시/);
  assert.match(err({ code: "FIGURE_NOT_ALLOWED" }), /^고른 그림 파일 중 하나는/);
  assert.equal(err({ code: "FIGURE_NOT_ALLOWED", index: 21 }), "그림은 최대 20장이에요.");
  assert.match(err({ code: "FIGURE_NOT_ALLOWED", index: 2 }), /^그림 2의 파일은 쓸 수 없어요/);
  assert.equal(err({ code: "PUBLISH_REQUIREMENTS", missing: [], figures: [{ index: 1, problem: "alt" }] }, 422), "공개하려면 고쳐야 해요: 그림 1: 대체 텍스트 필요.");
});
