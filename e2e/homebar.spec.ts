import { test, expect, request as pwRequest, type Browser, type Page } from "@playwright/test";
import { BE_URL, newPassword, verifyEmailInSession } from "./support/accounts";
import { warm } from "./support/ui";

// 내 홈바(/homebar)와 "내 홈바 재료로만 추천". 실제 FE(localhost:3000)→BE→DB. BE는 HOMEBAR·HIGHBALL·COCKTAIL_CATALOG를 켜고,
// 승인된 칵테일 카탈로그가 있는 시험 DB를 써야 한다. AI를 실제로 부르는 시험은 E2E_REAL_AI=1 일 때만 돈다.
const REAL_AI = process.env.E2E_REAL_AI === "1";

async function freshUser(browser: Browser, project: Record<string, unknown>, tag: string, bar: string[] = []) {
  const email = `m4qa-bar-${tag}-${Date.now()}@example.test`;
  const pw = newPassword();
  const be = await pwRequest.newContext({ baseURL: BE_URL });
  await verifyEmailInSession(be, email);
  const res = await be.post("/api/auth/signup", { data: { email, pw, name: `QA 홈바 ${tag}`, agreedRequired: true, adultConfirmed: true } });
  expect(res.ok(), `signup status ${res.status()}`).toBeTruthy();
  await be.dispose();
  const keys = ["viewport", "userAgent", "deviceScaleFactor", "isMobile", "hasTouch", "locale"];
  const ctx = await browser.newContext({ ...Object.fromEntries(keys.filter((k) => k in project).map((k) => [k, project[k]])), storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  expect((await page.request.post("/api/auth/login", { data: { email, pw } })).ok()).toBeTruthy();
  // 공지와 첫 업적 축하 창은 이 시험의 대상이 아니므로 뜨면 닫는다.
  await page.addLocatorHandler(page.getByRole("button", { name: "확인 및 닫기" }), (b) => b.click());
  const celebration = page.getByRole("dialog", { name: "첫 업적을 받았어요" });
  await page.addLocatorHandler(celebration, () => celebration.getByRole("button", { name: "닫기" }).click());
  if (bar.length) {
    const all = (await (await page.request.get("/api/homebar")).json()).ingredients as { id: number; name: string }[];
    const ids = bar.map((n) => all.find((i) => i.name === n)!.id);
    const csrf = (await ctx.cookies()).find((c) => c.name === "XSRF-TOKEN")?.value ?? "";
    expect((await page.request.put("/api/homebar/items", { data: { ingredientIds: ids }, headers: { "X-XSRF-TOKEN": csrf } })).ok()).toBeTruthy();
  }
  return { ctx, page, email, pw };
}

const saved = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/api/homebar/items") && r.request().method() === "PUT");
async function pick(page: Page, name: string) {
  await page.getByRole("searchbox", { name: "재료 찾기" }).fill(name);
  const done = saved(page);
  await page.getByRole("button", { name, exact: true }).click();
  return done;
}
const results = (page: Page) => page.locator("#homebar-results");
const card = (page: Page, name: string) => results(page).locator("li summary").filter({ hasText: name });
const bartender = async (page: Page) => { await page.goto("/cocktail"); await page.getByRole("button", { name: /집에서 만들래요/ }).click(); };
const only = (page: Page) => page.getByRole("checkbox", { name: "내 홈바 재료로만 추천" });
const submit = (page: Page) => page.getByRole("button", { name: "칵테일 추천받기" });

test.beforeAll(async ({ request }) => { test.setTimeout(300_000); await warm(request, ["/main", "/homebar", "/cocktail", "/highball", "/login"]); });

test.describe("HB 내 홈바", () => {
  test("E1·E2 메뉴로 들어가 재료를 고르면 저장되고 결과가 바뀌며, 새로고침해도 남는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e1");
    await page.goto("/main");
    const menu = page.getByRole("button", { name: "메뉴 열기" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("link", { name: /^내 홈바/ }).filter({ visible: true }).click();
    await expect(page.getByRole("heading", { name: "내 홈바" })).toBeVisible();
    await expect(results(page).getByRole("status")).toHaveText("가진 재료를 골라 주세요");

    for (const name of ["버번 위스키", "소다수"]) expect((await pick(page, name)).status()).toBe(200);
    await expect(card(page, "위스키 하이볼")).toBeVisible();
    const lime = results(page).locator("details").filter({ hasText: /^라임 주스 →/ });
    await results(page).getByRole("button", { name: /다른 재료 \d+가지 더 보기/ }).click();
    await lime.locator("> summary").click();
    await expect(lime.locator("li").filter({ hasText: "버번 리키" })).toBeVisible();

    expect((await pick(page, "라임 주스")).status()).toBe(200);
    await expect(lime).toHaveCount(0);
    await results(page).getByRole("button", { name: /잔 더 보기/ }).click();
    await card(page, "버번 리키").click();
    await expect(results(page).getByText("알레르기", { exact: true }).first()).toBeAttached();

    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 3개" })).toBeVisible();
    await expect(page.getByText("라임 주스, 버번 위스키, 소다수")).toBeVisible();
    await ctx.close();
  });

  test("맛을 고르면 순서만 바뀌고 빠지는 잔은 없다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "taste", ["버번 위스키", "소다수", "라임 주스", "진저 에일", "콜라"]);
    await page.goto("/homebar");
    await results(page).getByRole("button", { name: /잔 더 보기/ }).click();
    const more = results(page).locator("section > details");
    await expect(more).toHaveCount(6);
    await results(page).getByRole("button", { name: /다른 재료 \d+가지 더 보기/ }).click();
    expect(await more.count()).toBeGreaterThan(6);
    const names = () => results(page).locator("> ul > li summary").allInnerTexts();
    const before = await names();
    await results(page).getByRole("button", { name: "상큼하게" }).click();
    const after = await names();
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
    await ctx.close();
  });

  test("E3 저장에 실패하면 고른 재료를 남기고, 다시 시도하면 저장된다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e3");
    await page.goto("/homebar");
    await page.getByRole("searchbox", { name: "재료 찾기" }).fill("진");
    await page.route("**/api/homebar/items", (r) => r.abort());
    const gin = page.getByRole("button", { name: /^(✓ )?진$/ });
    await gin.click();
    await expect(page.getByRole("alert").filter({ hasText: "저장하지 못했어요" })).toBeVisible();
    await expect(gin).toHaveAttribute("aria-pressed", "true");
    await page.unroute("**/api/homebar/items");
    const done = saved(page);
    await page.getByRole("button", { name: "다시 시도" }).click();
    expect((await done).status()).toBe(200);
    await expect(page.getByRole("alert").filter({ hasText: "저장하지 못했어요" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 1개" })).toBeVisible();
    await ctx.close();
  });

  test("빠르게 여러 개를 눌러도 마지막 상태가 저장된다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "fast");
    await page.goto("/homebar");
    const chips = page.getByRole("group", { name: "술" }).getByRole("button");
    await expect(chips.first()).toBeVisible();
    for (let i = 0; i < 6; i++) await chips.nth(i).click();
    await chips.nth(0).click();
    await expect(results(page)).toHaveAttribute("aria-busy", "false");
    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 5개" })).toBeVisible();
    await ctx.close();
  });

  test("E4 로그인이 풀리면 안내하고, 다시 로그인하면 저장된 홈바로 돌아온다", async ({ browser }, info) => {
    const { ctx, page, email, pw } = await freshUser(browser, info.project.use as Record<string, unknown>, "e4", ["진"]);
    await page.goto("/homebar");
    await page.getByRole("button", { name: "재료 고치기" }).click();
    await ctx.clearCookies();
    await page.getByRole("searchbox", { name: "재료 찾기" }).fill("토닉 워터");
    await page.getByRole("button", { name: "토닉 워터", exact: true }).click();
    await page.getByRole("alert").getByRole("link", { name: "다시 로그인" }).click();
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(pw);
    await page.locator('input[type="password"]').press("Enter");
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(page.getByRole("heading", { name: "가진 재료 1개" })).toBeVisible();
    await ctx.close();
  });

  test("E6 가로로 넘치지 않고 누르는 곳이 44px 이상이며 키보드로 고를 수 있다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e6", ["버번 위스키", "소다수", "라임 주스"]);
    await page.goto("/homebar");
    await page.getByRole("button", { name: "재료 고치기" }).click();
    await expect(page.getByRole("group", { name: "술" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const small = await page.locator("main button:visible, main summary:visible, main input:visible").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
    expect(small).toEqual([]);
    const chip = page.getByRole("button", { name: "보드카", exact: true });
    await chip.focus();
    const done = saved(page);
    await page.keyboard.press("Space");
    expect((await done).status()).toBe(200);
    await page.screenshot({ path: info.outputPath("homebar.png"), fullPage: true });
    await ctx.close();
  });
});

test.describe("HB 칵테일 추천 연결", () => {
  test("E9 재료가 없거나 만들 수 있는 칵테일이 없으면 고를 수 없고, 주문서는 홈바에 다녀와도 남는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e9");
    await page.goto("/cocktail");
    await expect(only(page)).toHaveCount(0);
    await page.getByRole("button", { name: /집에서 만들래요/ }).click();
    await expect(page.getByText("저장한 재료가 아직 없어요.")).toBeVisible();
    await expect(only(page)).toBeDisabled();
    await page.getByRole("button", { name: "상큼한", exact: true }).click();
    await page.getByRole("link", { name: "내 홈바에 재료 넣기" }).click();
    expect((await pick(page, "진")).status()).toBe(200);
    await page.goBack();
    await expect(page.getByRole("button", { name: "상큼한", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/만들 수 있는 칵테일이 아직 없어요/)).toBeVisible();
    await expect(only(page)).toBeDisabled();
    await ctx.close();
  });

  test("E9 조건에 맞는 칵테일이 없으면 AI 없이 안내하고 횟수를 쓰지 않는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "none", ["진", "토닉 워터"]);
    const used = async () => JSON.stringify(await (await page.request.get("/api/user/token")).json());
    const before = await used();
    await bartender(page);
    await only(page).check();
    const dislike = page.getByLabel("그 외 기피 재료 직접 입력");
    await dislike.fill("토닉 워터");
    await dislike.press("Enter");
    await submit(page).click();
    await expect(page.getByText(/가진 재료로 만들 수 있는 칵테일 중에 조건에 맞는 것이 없어요/)).toBeVisible({ timeout: 30_000 });
    expect(await used()).toBe(before);
    await expect(only(page)).toBeChecked();
    await ctx.close();
  });

  test("스위치는 요청에만 실리고, 바에서 주문으로 바꾸면 빠진다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "flag", ["진", "토닉 워터"]);
    const sent: Record<string, unknown>[] = [];
    await page.route("**/api/gemini", (r) => { sent.push(r.request().postDataJSON().data); return r.fulfill({ status: 503, contentType: "application/json", body: "{}" }); });
    await bartender(page);
    await only(page).check();
    await submit(page).click();
    await expect.poll(() => sent.length).toBe(1);
    await page.getByRole("button", { name: "바에서 주문할래요" }).click();
    await submit(page).click();
    await expect.poll(() => sent.length).toBe(2);
    await page.getByRole("button", { name: /집에서 만들래요/ }).click();
    await expect(only(page)).not.toBeChecked();
    expect(sent.map((d) => d.homeBarOnly)).toEqual([true, undefined]);
    await ctx.close();
  });

  test("E8 실제 AI: 두 잔 모두 가진 재료로 만들 수 있고 저장된다", async ({ browser }, info) => {
    test.skip(!REAL_AI, "E2E_REAL_AI=1 일 때만");
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "real", ["진", "토닉 워터", "라임 주스", "설탕 시럽", "보드카", "깔루아", "소다수"]);
    const ready = ((await (await page.request.get("/api/homebar")).json()).ready as { nameKo: string; recommendable: boolean }[]).filter((r) => r.recommendable).map((r) => r.nameKo);
    await bartender(page);
    await only(page).check();
    const names: string[] = [];
    for (const button of [submit(page), page.getByRole("button", { name: "다른 한 잔 부탁해요" })]) {
      const save = page.waitForResponse((r) => r.url().endsWith("/api/cocktails") && r.request().method() === "POST", { timeout: 60_000 });
      await button.click();
      expect((await save).status()).toBeLessThan(300);
      await expect(page.getByText("내 홈바 재료로 골랐어요")).toBeVisible();
      names.push((await page.getByRole("heading", { level: 1 }).innerText()).trim());
    }
    expect(names[0]).not.toBe(names[1]);
    for (const n of names) expect(ready).toContain(n);
    await page.screenshot({ path: info.outputPath("recommended.png"), fullPage: true });
    await ctx.close();
  });

  test("E10 실제 AI: 스위치를 켜지 않은 추천은 지금처럼 동작한다", async ({ browser }, info) => {
    test.skip(!REAL_AI, "E2E_REAL_AI=1 일 때만");
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "plain", ["진"]);
    await page.goto("/cocktail");
    const save = page.waitForResponse((r) => r.url().endsWith("/api/cocktails") && r.request().method() === "POST", { timeout: 60_000 });
    await submit(page).click();
    expect((await save).status()).toBeLessThan(300);
    await expect(page.getByRole("heading", { name: "고른 이유" })).toBeVisible();
    await expect(page.getByText("내 홈바 재료로 골랐어요")).toHaveCount(0);
    await ctx.close();
  });
});
