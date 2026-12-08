import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Public wiki (W5) against a running FE + BE with WIKI_ENABLED and published test articles. No sign-in needed: run with --no-deps.
// WIKI_E2E_ARTICLE must name a published article whose body has two or more "##" headings.
const ARTICLE = process.env.WIKI_E2E_ARTICLE ?? "zz-w5-rich";
const PAGES = ["/wiki", `/wiki/${ARTICLE}`, "/wiki/category/basics", "/wiki/search?q=%EC%8B%B1%EB%AA%B0"];

async function axe(page: Page) {
  await page.waitForLoadState("networkidle");
  // Same pin as e2e/a11y.spec.ts: @axe-core/playwright types a different playwright-core Page.
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  for (const x of r.violations) test.info().annotations.push({ type: `${x.impact}:${x.id}`, description: `${x.nodes.length} — ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}` });
  return r.violations.filter((x) => x.impact === "critical" || x.impact === "serious").map((x) => `${x.id}(${x.nodes.length})`);
}

// The status line is also mirrored in an sr-only live region; .last() is the visible one.
const status = (page: Page, text: string) => page.getByText(text, { exact: true }).last();

test.describe("WK 공개 위키", () => {
  for (const path of PAGES) {
    test(`WK-A ${path} axe critical/serious 0`, async ({ page }) => {
      await page.goto(path);
      expect(await axe(page)).toEqual([]);
    });
  }

  test("WK-1 없는 문서·분야는 HTTP 404, 404 화면은 noindex", async ({ page }) => {
    for (const path of ["/wiki/no-such-doc", "/wiki/BAD_SLUG", "/wiki/category/nope"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    await expect(page.getByRole("heading", { level: 1, name: "문서를 찾을 수 없어요" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("WK-2 문서: h1 하나, 목차 링크가 소제목으로 이동, 본문 바로가기", async ({ page, isMobile, browserName }) => {
    await page.goto(`/wiki/${ARTICLE}`);
    await expect(page.locator("h1")).toHaveCount(1);
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(2);
    // WebKit (Safari's default "Tab to links" off) moves Tab past every link, the skip link included: checked in Chromium only.
    if (browserName !== "webkit") {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "본문으로" })).toBeFocused();
    }
    if (isMobile) {
      await expect(page.getByRole("navigation", { name: "목차" })).toBeHidden();
      await page.locator("details.wk-toc > summary").click();
    }
    const toc = isMobile ? page.locator("details.wk-toc a").nth(1) : page.getByRole("navigation", { name: "목차" }).getByRole("link").nth(1);
    const id = decodeURIComponent((await toc.getAttribute("href"))!.slice(1));
    await toc.click();
    await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
  });

  test("WK-6 상단 메뉴: 메인·위스키 추천·칵테일 추천이 각 화면으로, 화면 안에 다 보임 / 클릭 이동 뒤 본문으로는 숨김", async ({ page }) => {
    await page.goto("/wiki");
    const nav = page.getByRole("navigation", { name: "서비스" });
    for (const [name, href] of [["메인", "/main"], ["위스키 추천", "/mood/verified"], ["칵테일 추천", "/cocktail"]]) {
      const link = nav.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('main a[href^="/wiki/"]').first().click();
    await page.waitForURL(/\/wiki\/.+/);
    // Article pages add 검색 on small screens: every link one line and fully on screen, down to 320px phones.
    const size = page.viewportSize()!;
    for (const width of [size.width, 375, 320]) {
      await page.setViewportSize({ width: Math.min(width, size.width), height: size.height });
      for (const l of await nav.getByRole("link").all()) {
        expect((await l.boundingBox())!.height, `${width}px`).toBeLessThanOrEqual(48);
        await expect(l).toBeInViewport({ ratio: 1 });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}px`).toBe(true);
    }
    await page.setViewportSize(size);
    // sr-only keeps it 1×1 px; shown (focus-visible) it is a full button.
    await expect.poll(async () => (await page.getByRole("link", { name: "본문으로" }).boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  });

  test("WK-3 검색: 바뀐 검색어 유지·뒤로 가기 복원·지우기 후 입력칸 포커스", async ({ page }) => {
    await page.goto("/wiki/search?q=%EC%8B%B1%EA%B8%80%EB%AA%B0%ED%8A%B8");
    const box = page.getByRole("searchbox");
    await box.fill("싱몰");
    await expect(status(page, '"싱몰" 검색 결과 1건')).toBeVisible();
    await expect(page).toHaveURL(/q=%EC%8B%B1%EB%AA%B0/);
    await page.getByRole("link", { name: /싱글 몰트/ }).click();
    await expect(page).toHaveURL(/\/wiki\/single-malt$/);
    await page.goBack();
    await expect(box).toHaveValue("싱몰");
    await page.getByRole("button", { name: "검색어 지우기" }).click();
    await expect(box).toBeFocused();
    await expect(status(page, "검색어를 입력해 주세요")).toBeVisible();
  });

  test("WK-4 검색: 결과 뒤에 검색어를 바꾸면 이전 건수를 새 검색어에 붙이지 않음", async ({ page }) => {
    await page.goto("/wiki/search?q=%EC%8B%B1%EB%AA%B0");
    await expect(status(page, '"싱몰" 검색 결과 1건')).toBeVisible();
    // Hold the next search so the in-between state can be seen.
    await page.route("**/api/wiki/search**", async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await page.getByRole("searchbox").fill("없는말입니다");
    await expect(status(page, "찾는 중…")).toBeVisible();
    await expect(page.getByText('"없는말입니다" 검색 결과 1건')).toHaveCount(0);
    await expect(page.getByText("찾는 문서가 아직 없어요.")).toBeVisible();
  });

  test("WK-5 검색: 429면 다시 찾기 대신 분야 목록, 503이면 점검 안내", async ({ page }) => {
    await page.route("**/api/wiki/search**", (route) => route.fulfill({ status: 429, body: "{}" }));
    await page.goto("/wiki/search?q=%ED%94%BC%ED%8A%B8");
    await expect(page.getByRole("alert").filter({ hasText: "1분쯤 뒤" })).toBeVisible(); // Next's empty route announcer is also role=alert
    await expect(page.getByRole("button", { name: "다시 찾기" })).toHaveCount(0);
    await page.unroute("**/api/wiki/search**");
    await page.route("**/api/wiki/search**", (route) => route.fulfill({ status: 503, body: "{}" }));
    await page.getByRole("searchbox").fill("셰리");
    await expect(page.getByRole("alert").filter({ hasText: "점검" })).toBeVisible();
    await expect(page.getByRole("button", { name: "다시 찾기" })).toBeVisible();
  });
});
