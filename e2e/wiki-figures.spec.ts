import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// W11 그림 1단계 (TEST_PLAN-WIKI-W11 E-1~E-5, A-1) on real screens: FE(next start, 그림 플래그 켬) → BE(8082, 그림 플래그·목록 주소) → 복사 DB.
// Run desktop first (it creates the article and leaves its slug in e2e/.output), then mobile. Run with --no-deps.
// E2E_FIG_LIST_DOWN=1: only WF-4, against a BE whose WIKI_FIGURE_LIST_URL points nowhere.
const BE = process.env.E2E_API_URL ?? "http://localhost:8082";
const credFile = process.env.WIKI_E2E_CRED;
const cred: Record<string, string> = credFile
  ? Object.fromEntries(fs.readFileSync(credFile, "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
  : {};
const LIST_DOWN = process.env.E2E_FIG_LIST_DOWN === "1";
const STATE = path.join(os.tmpdir(), "rw-w11-article.json"); // e2e/.output is cleared on every run
const RUN = Date.now().toString(36);
const FILE = "cask-sizes.svg";
const ALT = "배럴은 약 200L, 혹스헤드는 약 250L, 버트는 약 500L로 버트가 가장 크다.";

async function signIn(ctx: BrowserContext, email: string) {
  await ctx.request.get(`${BE}/api/auth/me`);
  const xsrf = (await ctx.cookies(BE)).find((c) => c.name === "XSRF-TOKEN")?.value;
  const r = await ctx.request.post(`${BE}/api/auth/login`, { data: { email, pw: cred.password }, headers: xsrf ? { "X-XSRF-TOKEN": decodeURIComponent(xsrf) } : {} });
  expect(r.status(), "login").toBe(200);
}

async function axe(page: Page) {
  await page.waitForLoadState("networkidle");
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  for (const x of r.violations) test.info().annotations.push({ type: `${x.impact}:${x.id}`, description: `${x.nodes.length} — ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}` });
  return r.violations.filter((x) => x.impact === "critical" || x.impact === "serious").map((x) => `${x.id}(${x.nodes.length})`);
}

const band = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const saved = (): { id: number; slug: string } | null => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : null);

async function publish(page: Page, reason: string) {
  await page.getByRole("button", { name: "공개하기…" }).click();
  const d = page.getByRole("dialog", { name: "공개하기" });
  await d.getByLabel(/변경 사유/).fill(reason);
  await d.getByRole("button", { name: /^개정판 \d+ 공개$/ }).click();
  await expect(d).toBeHidden();
}

test.describe.configure({ mode: "serial" });

test.describe("WF 위키 그림", () => {
  test.skip(!credFile, "WIKI_E2E_CRED 없음");

  test("WF-1 편집: 그림 선택(쓰는 중 막기·사라진 소제목 경고) → 저장 → 점검 → 공개 → 공개 문서 소제목 아래", async ({ context, page, isMobile }) => {
    test.skip(isMobile || LIST_DOWN, "편집 흐름은 데스크톱");
    const slug = `zz-w11-${RUN}`;
    await signIn(context, cred.email);
    await page.goto("/admin/wiki/new");
    await page.getByLabel(/제목\(한\)/).fill(`그림 시험 ${RUN}`);
    await page.getByLabel(/^요약/).fill("통 크기를 그림으로 비교한 시험 문서");
    await page.locator("#wk-md").fill("## 정의\n위스키를 담아 익히는 나무통.\n\n## 캐스크 크기\n통마다 크기가 다르다.");
    await page.getByRole("button", { name: /출처 추가/ }).click();
    await page.getByLabel("제목", { exact: true }).fill("Scotch Whisky Regulations 2009");
    await page.locator("#wk-slug").fill(slug);
    await page.getByRole("combobox", { name: /분야/ }).selectOption("cask");

    const figures = page.getByRole("group", { name: /^그림/ });
    await figures.getByRole("button", { name: "+ 그림 추가" }).click();
    await page.locator("#wk-fig-0-file").selectOption(FILE);
    await page.locator("#wk-fig-0-section").selectOption({ label: "소제목 ‘캐스크 크기’ 아래" });
    // 두 번째 카드: 그림 1이 쓰는 파일·위치는 보이지만 막혀 있다.
    await figures.getByRole("button", { name: "+ 그림 추가" }).click();
    await expect(page.locator("#wk-fig-1-file option", { hasText: `${FILE} · 340×196 — 그림 1에서 쓰는 중` })).toHaveAttribute("disabled", "");
    await expect(page.locator("#wk-fig-1-section option", { hasText: "소제목 ‘캐스크 크기’ 아래 — 그림 1에서 쓰는 중" })).toHaveAttribute("disabled", "");
    await figures.getByRole("button", { name: "그림 2 빼기" }).click();
    // 소제목 이름을 바꾸면 카드에 바로 경고, 되돌리면 사라진다.
    await page.locator("#wk-md").fill("## 정의\n위스키를 담아 익히는 나무통.\n\n## 통 크기\n통마다 크기가 다르다.");
    await expect(page.getByText("⚠ 고른 소제목 ‘캐스크 크기’이 본문에 없어요.", { exact: false })).toBeVisible();
    await page.locator("#wk-md").fill("## 정의\n위스키를 담아 익히는 나무통.\n\n## 캐스크 크기\n통마다 크기가 다르다.");
    await expect(page.getByText("고른 소제목 ‘캐스크 크기’이 본문에 없어요", { exact: false })).toHaveCount(0);

    // 대체 텍스트·라이선스 없이 공개하려 하면 그림별 점검이 막는다.
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "새 문서를 초안으로 저장했어요.")).toBeVisible();
    const id = Number(page.url().split("/").pop());
    await page.getByRole("button", { name: "공개하기…" }).click();
    const d = page.getByRole("dialog", { name: "공개하기" });
    const checks = d.getByRole("list", { name: "공개 전 점검" });
    await expect(checks).toContainText("✗ 그림 1: 대체 텍스트 필요");
    await expect(checks).toContainText("✗ 그림 1: 라이선스 선택 필요");
    await d.getByRole("button", { name: "그림 1: 대체 텍스트 필요 고치러 가기" }).click();
    await expect(page.locator("#wk-fig-0-alt")).toBeFocused();
    await page.locator("#wk-fig-0-alt").fill(ALT);
    await page.locator("#wk-fig-0-license").selectOption("SELF");
    await page.getByLabel(/설명 문구/).fill("스카치 위스키 기준, 통마다 차이가 있어요.");
    // 미리보기도 같은 컴포넌트로 소제목 아래에 그린다.
    const preview = page.getByRole("region", { name: "미리보기" });
    await expect(preview.locator('h2#캐스크-크기 + figure img')).toHaveAttribute("alt", ALT);
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "초안을 저장했어요.")).toBeVisible();
    const stored = await (await page.request.get(`${BE}/api/admin/wiki/articles/${id}`)).json();
    expect(stored.figures).toEqual([expect.objectContaining({ file: FILE, section: "캐스크-크기", width: 340, height: 196, license: "SELF" })]);
    await publish(page, "첫 공개");
    await expect(band(page, /공개 완료\. 공개 화면 갱신됨\./)).toBeVisible();
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify({ id, slug }));

    const res = await page.goto(`/wiki/${slug}`);
    expect(res?.headers()["content-security-policy"], "문서 화면에는 그림용 CSP가 없음").toBe("frame-ancestors 'none'");
    const fig = page.locator("h2#캐스크-크기 + figure");
    const img = fig.locator("img");
    await expect(img).toHaveAttribute("loading", "lazy");
    await expect(img).toHaveAttribute("decoding", "async");
    await expect(img).toHaveAttribute("width", "340");
    await expect(img).toHaveAttribute("src", `/wiki-assets/${FILE}`);
    await expect(fig.locator("figcaption")).toHaveText("스카치 위스키 기준, 통마다 차이가 있어요.");
    await expect(fig.locator("p.wk-figure-credit")).toHaveText("그림: 데일리 바텐더 자체 제작");
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    await expect(fig.locator("[aria-busy]")).toHaveCount(0);
    const jsonLd = JSON.parse((await page.locator('.wk-wood > script[type="application/ld+json"]').textContent()) ?? "[]");
    expect(jsonLd[0].image).toBe(`https://turt1e18.work/wiki-assets/${FILE}`);
    expect(await axe(page), "공개 문서 axe").toEqual([]);
  });

  test("WF-2 공개 문서: 칸 높이가 먼저 잡히고, 느리면 200ms 뒤 반짝임(동작 줄이기면 없음), 404면 안내+대체 텍스트+다시 불러오기", async ({ page }) => {
    const a = saved();
    test.skip(!a || LIST_DOWN, "WF-1 필요");
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    await page.route(`**/wiki-assets/${FILE}*`, async (route) => { await gate; await route.continue(); });
    await page.goto(`/wiki/${a!.slug}`);
    const fig = page.locator("h2#캐스크-크기 + figure");
    const box = fig.locator(".wk-figure-box");
    await box.scrollIntoViewIfNeeded();
    const r = (await box.boundingBox())!;
    expect(Math.abs(r.height - (r.width * 196) / 340), "비율대로 칸이 먼저 잡힘").toBeLessThan(2);
    await expect(box).toHaveAttribute("aria-busy", "true");
    await expect(box).toContainText("그림 불러오는 중");
    await expect(box).toHaveClass(/wk-figure-slow/);
    expect(await box.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("wk-shimmer");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await box.evaluate((el) => getComputedStyle(el, "::after").content), "동작 줄이기: 반짝임 없음").toBe("none");
    release();
    await expect(box).not.toHaveAttribute("aria-busy", "true");
    await page.unroute(`**/wiki-assets/${FILE}*`);

    // 파일 404 → 같은 칸에 안내와 대체 텍스트 전체, 다시 불러오기로 복구.
    await page.route(`**/wiki-assets/${FILE}*`, (route) => route.fulfill({ status: 404, body: "" }));
    await page.reload();
    await fig.scrollIntoViewIfNeeded();
    await expect(fig).toContainText("그림을 불러오지 못했어요. 그림 내용은 이래요.");
    await expect(fig).toContainText(ALT);
    await expect(page.getByRole("heading", { name: "정의" })).toBeVisible(); // 문서 나머지는 그대로
    await page.unroute(`**/wiki-assets/${FILE}*`);
    await fig.getByRole("button", { name: "다시 불러오기" }).click();
    await expect(fig).toBeFocused();
    await expect.poll(() => fig.locator("img").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    await expect(fig).not.toContainText("그림을 불러오지 못했어요");
  });

  test("WF-3 요약 아래로 옮기면 eager로 요약 바로 밑에 보인다", async ({ context, page, isMobile }) => {
    const a = saved();
    test.skip(isMobile || !a || LIST_DOWN, "WF-1 필요, 데스크톱");
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${a!.id}`);
    await page.locator("#wk-fig-0-section").selectOption("summary");
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "초안을 저장했어요.")).toBeVisible();
    await publish(page, "그림을 요약 아래로");
    await expect(band(page, /공개 완료/)).toBeVisible();
    await page.goto(`/wiki/${a!.slug}`);
    const img = page.locator("figure img");
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute("loading", "eager");
    const order = await page.evaluate(() => {
      const fig = document.querySelector("figure")!; const h2 = document.getElementById("정의")!;
      return !!(fig.compareDocumentPosition(h2) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(order, "요약 아래, 첫 소제목 위").toBe(true);
    expect(await axe(page), "요약 그림 공개 문서 axe").toEqual([]);
    await page.goto(`/admin/wiki/${a!.id}`);
    expect(await axe(page), "편집 화면 axe").toEqual([]);
  });

  test("WF-4 그림 목록을 못 받으면 저장 503 안내, 입력은 그대로, 서버 초안은 그대로", async ({ context, page, isMobile }) => {
    const a = saved();
    test.skip(isMobile || !a || !LIST_DOWN, "E2E_FIG_LIST_DOWN=1 + 목록 주소를 끊은 BE에서만");
    await signIn(context, cred.email);
    const before = await (await page.request.get(`${BE}/api/admin/wiki/articles/${a!.id}`)).json();
    await page.goto(`/admin/wiki/${a!.id}`);
    await page.locator("#wk-fig-0-alt").fill(`${ALT} 고침`);
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "서버에서 그림 목록을 확인하지 못해 저장하지 못했어요. 입력은 그대로 있어요." })).toBeVisible();
    await expect(page.locator("#wk-fig-0-alt")).toHaveValue(`${ALT} 고침`);
    const after = await (await page.request.get(`${BE}/api/admin/wiki/articles/${a!.id}`)).json();
    expect(after.version).toBe(before.version);
    expect(after.figures).toEqual(before.figures);
  });
});
