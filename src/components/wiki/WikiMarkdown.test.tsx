import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { renderWikiMarkdown } from "./WikiMarkdown";

const html = (md: string) => renderToStaticMarkup(renderWikiMarkdown(md).body);

test("U-1 raw HTML, images and unsafe schemes never reach the page", () => {
  const out = html([
    "앞 <script>alert(1)</script> 뒤",
    '<img src=x onerror="alert(1)">',
    "![그림](https://example.org/a.png)",
    "[나쁜](javascript:alert(1)) [데이터](data:text/html;base64,PHNjcmlwdD4=) [vb](vbscript:msgbox(1))",
  ].join("\n\n"));
  for (const bad of ["<script", "<img", "onerror", "javascript:", "data:text", "vbscript:"]) assert.ok(!out.includes(bad), bad);
  assert.ok(out.includes("앞") && out.includes("뒤"));
});

test("U-2 only h2 and below, ids match the table of contents", () => {
  const { body, toc } = renderWikiMarkdown("# 첫 제목\n\n## 자세히\n\n### 하위\n\n## 자세히\n\n## 법적 정의\n");
  const out = renderToStaticMarkup(body);
  assert.ok(!out.includes("<h1"));
  assert.deepEqual(toc, [
    { id: "첫-제목", label: "첫 제목" }, { id: "자세히", label: "자세히" }, { id: "자세히-2", label: "자세히" }, { id: "법적-정의", label: "법적 정의" },
  ]);
  for (const t of toc) assert.ok(out.includes(`<h2 id="${t.id}">`), t.id);
  assert.ok(out.includes('<h3 id="하위">'));
});

test("U-3 links, tables and footnotes", () => {
  const out = html("[법령](https://www.legislation.gov.uk/uksi/2009/2890) · [피트](/wiki/peat) · [정의](#정의)\n\n| 구분 | 내용 |\n|---|---|\n| ABV | 40% |\n\n문장[^1]\n\n[^1]: 출처 설명");
  assert.match(out, /<a href="https:\/\/www\.legislation\.gov\.uk\/uksi\/2009\/2890" target="_blank" rel="noopener noreferrer nofollow">법령<span class="sr-only">\(새 창\)<\/span><\/a>/);
  assert.ok(out.includes('<a href="/wiki/peat">피트</a>'));
  assert.ok(out.includes(`<a href="#${encodeURIComponent("정의")}">정의</a>`)); // browsers decode the fragment before matching the id
  assert.ok(out.includes('<div class="wk-table-wrap" tabindex="0" role="region" aria-label="표, 가로로 밀어 보기"><table>'));
  const ref = out.match(/<a href="#(user-content-fn-1)" id="(user-content-fnref-1)"/);
  assert.ok(ref, "footnote reference");
  assert.ok(out.includes(`id="${ref![1]}"`) && out.includes(`href="#${ref![2]}"`), "round trip");
  assert.ok(out.includes("각주") && out.includes("본문 1번 각주로 돌아가기"));
});

test("U-9 굵게 끝이 문장부호여도 바로 뒤 한글과 붙어 있으면 굵게(CJK 규칙), 다른 표기는 그대로", () => {
  const out = html("**셰리 캐스크(Sherry Cask)**는 · **'셰리'**를 · **굵게.**다음 · **굵게**한글 · **bold**text · 2*3*4 · *기울임*체");
  for (const s of ["셰리 캐스크(Sherry Cask)", "'셰리'", "굵게.", "굵게", "bold"]) assert.ok(out.includes(`<strong>${s.replace(/'/g, "&#x27;")}</strong>`), s);
  assert.ok(out.includes("2<em>3</em>4") || out.includes("2*3*4"), "숫자 사이 별표는 기존과 같게");
  assert.ok(out.includes("<em>기울임</em>체"));
});
