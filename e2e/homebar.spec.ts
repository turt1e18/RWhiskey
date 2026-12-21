import { test, expect, request as pwRequest, type Browser, type Page } from "@playwright/test";
import { BE_URL, newPassword, verifyEmailInSession } from "./support/accounts";
import { warm } from "./support/ui";

// 내 홈바(/homebar)와 "내 홈바 재료로만 추천". 실제 FE(localhost:3000)→BE→DB. BE는 HOMEBAR·HIGHBALL·COCKTAIL_CATALOG를 켜고,
// 승인된 칵테일 카탈로그가 있는 시험 DB를 써야 한다. AI를 실제로 부르는 시험은 E2E_REAL_AI=1 일 때만 돈다.
const REAL_AI = process.env.E2E_REAL_AI === "1";

async function freshUser(browser: Browser, project: Record<string, unknown>, tag: string, bar: string[] = []) {
  const email = `m4qa-bar-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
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
    expect((await page.request.put("/api/homebar/items", { data: { ingredientIds: ids, bottles: [] }, headers: { "X-XSRF-TOKEN": csrf } })).ok()).toBeTruthy();
  }
  return { ctx, page, email, pw };
}

const saved = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/api/homebar/items") && r.request().method() === "PUT");
/** 처음 온 사람의 흔한 재료 화면이면 전체 재료로 넘어간다. */
async function openAll(page: Page) {
  const search = page.getByRole("searchbox", { name: "재료 찾기" });
  const more = page.getByRole("button", { name: "다른 재료 더 넣기" });
  await expect(search.or(more)).toBeVisible();
  if (await more.isVisible()) await more.click();
}
async function pick(page: Page, name: string) {
  await openAll(page);
  await page.getByRole("searchbox", { name: "재료 찾기" }).fill(name);
  const done = saved(page);
  await page.getByRole("button", { name, exact: true }).click();
  return done;
}
const results = (page: Page) => page.locator("#homebar-results");
const card = (page: Page, name: string) => results(page).locator("li summary").filter({ hasText: name });
const bartender = async (page: Page) => { await page.goto("/cocktail"); await page.getByRole("button", { name: /집에서 만들래요/ }).click(); };
const only = (page: Page) => page.getByRole("checkbox", { name: "내 홈바 재료로만 추천" });
const askAi = (page: Page) => page.getByRole("button", { name: "AI에게 한 잔 골라 달라기" });
const aiNote = (page: Page) => page.locator("#homebar-ai-note");
const dislikes = (page: Page) => page.locator("#homebar-items details");
const dislikeNuts = async (page: Page) => { await dislikes(page).getByText("바꾸기").click(); await dislikes(page).getByRole("button", { name: "견과류" }).click(); };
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
    await expect(results(page).getByRole("status")).toHaveText("재료를 고르면 만들 수 있는 잔이 여기에 나와요");

    for (const name of ["버번 위스키", "소다수"]) expect((await pick(page, name)).status()).toBe(200);
    await expect(card(page, "위스키 하이볼")).toBeVisible();
    const lime = results(page).locator("details").filter({ hasText: /^라임 주스 →/ });
    await results(page).getByRole("button", { name: /다른 재료 \d+가지 더 보기/ }).click();
    await lime.locator("> summary").click();
    await expect(lime.locator("li").filter({ hasText: "버번 리키" })).toBeVisible();

    expect((await pick(page, "라임 주스")).status()).toBe(200);
    await expect(lime).toHaveCount(0);
    await card(page, "버번 리키").click();
    await expect(results(page).getByText("알레르기", { exact: true }).first()).toBeAttached();

    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 3개" })).toBeVisible();
    await expect(page.getByText("라임 주스, 버번 위스키, 소다수")).toBeVisible();
    await ctx.close();
  });

  test("맛을 고르면 순서만 바뀌고 빠지는 잔은 없다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "taste", ["버번 위스키", "소다수", "라임 주스", "진저 에일", "콜라", "진", "보드카", "토닉 워터"]);
    await page.goto("/homebar");
    await results(page).getByRole("button", { name: /잔 더 보기/ }).click();
    const more = results(page).locator("section > details");
    await expect(more).toHaveCount(6);
    await results(page).getByRole("button", { name: /다른 재료 \d+가지 더 보기/ }).click();
    expect(await more.count()).toBeGreaterThan(6);
    const names = () => results(page).locator("section > ul > li summary").allInnerTexts();
    const before = await names();
    await results(page).getByRole("button", { name: "상큼하게" }).click();
    const after = await names();
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
    await ctx.close();
  });

  test("E11 목록에 없는 술을 이름과 종류로 더하면 그 종류의 레시피에 쓰이고, 새로고침해도 남고, 뺄 수 있다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e11", ["토닉 워터"]);
    await page.goto("/homebar");
    await page.getByRole("button", { name: "재료 고치기" }).click();
    const add = async (name: string, kind: string) => {
      await page.getByRole("searchbox", { name: "재료 찾기" }).fill(name);
      await expect(page.getByText(/그 이름의 재료가 없어요/)).toBeVisible();
      await page.getByRole("button", { name: "목록에 없는 술 직접 추가" }).click();
      await expect(page.getByLabel("술 이름")).toHaveValue(name);
      await expect(page.getByRole("button", { name: "추가하기" })).toBeDisabled();
      await page.getByLabel("어떤 술에 가까운가요?").selectOption({ label: kind });
      const small = await page.locator("form button:visible, form input:visible, form select:visible").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).length);
      expect(small).toBe(0);
      const done = saved(page);
      await page.getByRole("button", { name: "추가하기" }).click();
      expect((await done).status()).toBe(200);
    };
    await add("지평 막걸리", "맞는 종류가 없어요");
    await expect(page.getByText("(쓰는 레시피 아직 없음)")).toBeVisible();
    await expect(askAi(page)).toBeDisabled();
    await add("봄베이 사파이어", "진");
    await expect(card(page, "진 토닉").first()).toBeVisible();
    // 고를 칵테일이 하나뿐이면 추천 횟수를 쓰게 하지 않고 이유를 알려 준다.
    await expect(askAi(page)).toBeDisabled();
    await expect(aiNote(page)).toContainText("1종뿐이라");
    await page.screenshot({ path: info.outputPath("bottles.png"), fullPage: true });

    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 3개" })).toBeVisible();
    await expect(page.getByText("토닉 워터, 봄베이 사파이어, 지평 막걸리")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.getByRole("button", { name: "재료 고치기" }).click();
    await page.getByRole("button", { name: "목록에 없는 술 직접 추가" }).click();
    await page.getByLabel("술 이름").fill(" 봄베이  사파이어 ");
    await expect(page.getByText("이미 추가한 술이에요.")).toBeVisible();
    await page.getByRole("button", { name: "닫기", exact: true }).click();
    const done = saved(page);
    await page.getByRole("button", { name: "봄베이 사파이어 빼기" }).click();
    expect((await done).status()).toBe(200);
    await expect(card(page, "진 토닉")).toHaveCount(0);
    await ctx.close();
  });

  test("E3 저장에 실패하면 고른 재료를 남기고, 다시 시도하면 저장된다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e3");
    await page.goto("/homebar");
    await openAll(page);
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
    await openAll(page);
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
  test("E13 메인 버튼으로 들어가면 흔한 재료부터 보이고, 하이볼 버튼도 남는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e13");
    await page.goto("/main");
    await expect(page.getByRole("link", { name: "하이볼 레시피 찾기" }).first()).toHaveAttribute("href", "/highball");
    await page.screenshot({ path: info.outputPath("main.png") });
    await page.getByRole("link", { name: "집에 있는 술로 만들기" }).first().click();
    await expect(page.getByRole("heading", { name: "집에 있는 술부터 눌러 주세요" })).toBeVisible();
    await expect(page.getByRole("group", { name: "집에 있는 술" }).getByRole("button")).toHaveCount(6);
    await expect(page.getByRole("group", { name: "집에 있는 음료" }).getByRole("button")).toHaveCount(4);
    await page.screenshot({ path: info.outputPath("start.png"), fullPage: true });
    for (const name of ["진", "토닉 워터"]) {
      const done = saved(page);
      await page.getByRole("button", { name, exact: true }).click();
      expect((await done).status()).toBe(200);
    }
    await expect(card(page, "진 토닉").first()).toBeVisible();
    await page.getByRole("button", { name: "다 골랐어요" }).click();
    await expect(results(page)).toBeFocused();
    await expect(page.getByText("진, 토닉 워터").or(page.getByText("토닉 워터, 진"))).toBeVisible();
    await ctx.close();
  });

  test("E13 로그인하지 않은 사람은 로그인 안내를 받고, 로그인하면 홈바로 온다", async ({ browser }, info) => {
    const { ctx, page, email, pw } = await freshUser(browser, info.project.use as Record<string, unknown>, "anon");
    await ctx.clearCookies();
    await page.goto("/main");
    await page.getByRole("link", { name: "집에 있는 술로 만들기" }).first().click();
    await page.getByRole("dialog", { name: "로그인이 필요해요" }).getByRole("link", { name: "로그인하기" }).click();
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(pw);
    await page.locator('input[type="password"]').press("Enter");
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(page.getByRole("heading", { name: "집에 있는 술부터 눌러 주세요" })).toBeVisible();
    await ctx.close();
  });

  test("E14 못 먹는 것은 만들 수 있는 잔, 하나만 더, AI 요청에서 모두 빠진다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e14", ["아마레토", "콜라", "코냑", "진", "토닉 워터", "보드카", "깔루아"]);
    const bar = await (await page.request.get("/api/homebar")).json() as { ready: { nameKo: string; ingredients: { allergenTags: string[] }[] }[]; oneMore: { recipes: { nameKo: string; ingredients: { allergenTags: string[] }[] }[] }[] };
    const nutty = (r: { ingredients: { allergenTags: string[] }[] }) => r.ingredients.some((i) => i.allergenTags.includes("NUT"));
    const bad = bar.ready.filter(nutty).map((r) => r.nameKo);
    expect(bad.length).toBeGreaterThan(0);
    const sent: Record<string, unknown>[] = [];
    await page.route("**/api/gemini", (r) => { sent.push(r.request().postDataJSON().data); return r.fulfill({ status: 503, contentType: "application/json", body: "{}" }); });
    await page.goto("/homebar");
    await dislikeNuts(page);
    await expect(results(page).getByText(`못 먹는 것이 든 ${bad.length}잔은 뺐어요.`)).toBeVisible();
    await expect(results(page).getByRole("status")).toHaveText(`지금 ${bar.ready.length - bad.length}잔 만들 수 있어요`);
    for (const more of [/잔 더 보기/, /다른 재료 \d+가지 더 보기/]) { const b = results(page).getByRole("button", { name: more }); if (await b.isVisible()) await b.click(); }
    const left = bar.oneMore.flatMap((g) => g.recipes).filter((r) => !nutty(r)).length + bar.ready.length - bad.length;
    await expect(results(page).locator("li summary")).toHaveCount(left);
    await page.getByLabel("오늘 기분은 어때요? (선택)").fill("비 와서 좀 쉬고 싶어");
    await page.screenshot({ path: info.outputPath("ask.png"), fullPage: true });
    await askAi(page).click();
    await expect(page.getByRole("region", { name: /오늘의 한 잔/ }).getByRole("alert")).toBeVisible();
    expect([sent[0].dislikes, sent[0].currentMood, sent[0].homeBarOnly]).toEqual([["견과류"], "비 와서 좀 쉬고 싶어", true]);
    await expect(page.getByLabel("오늘 기분은 어때요? (선택)")).toHaveValue("비 와서 좀 쉬고 싶어");
    await expect(dislikes(page).getByText("못 먹는 것 · 견과류 빼는 중")).toBeVisible();
    await ctx.close();
  });

  test("E16 비슷한 술로 만드는 잔은 따로 세고, AI 후보가 아닌 잔을 알려 주며, 휴대폰 첫 화면에 잔이 보인다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e16", ["위스키", "소다수", "라임 주스", "진", "토닉 워터", "보드카", "깔루아", "화이트 럼", "콜라", "설탕 시럽", "민트 잎"]);
    type R = { nameKo: string; recommendable: boolean; abvPercent: number; swaps: { need: string; use: string }[] };
    const ready = (await (await page.request.get("/api/homebar")).json()).ready as R[];
    const exact = ready.filter((r) => !r.swaps.length), similar = ready.filter((r) => r.swaps.length);
    const highballs = exact.filter((r) => !r.recommendable).length, softs = exact.filter((r) => r.recommendable && r.abvPercent === 0).length;
    const choices = exact.length - highballs - softs;
    expect(Math.min(choices - 1, highballs, softs, similar.length)).toBeGreaterThan(0);
    await page.goto("/homebar");
    await expect(results(page).getByRole("status")).toHaveText(`지금 ${exact.length}잔 만들 수 있어요`);
    await expect(aiNote(page).getByText(`칵테일 ${choices}종 중에서 기분에 맞춰 골라요. 추천 1회를 써요. 하이볼 ${highballs}잔, 무알콜 ${softs}잔, 비슷한 술로 만드는 ${similar.length}잔은 후보에 없으니`)).toBeVisible();
    // 위에서부터 내 재료·설정 → AI → 결과 순이다.
    const ys = await Promise.all([page.locator("#homebar-items"), page.locator("#homebar-ai"), results(page)].map(async (l) => (await l.boundingBox())!.y));
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    await page.screenshot({ path: info.outputPath("first.png") });
    const part = results(page).locator("section").filter({ has: page.getByRole("heading", { name: `비슷한 술로 만들 수 있는 ${similar.length}잔` }) });
    const more = part.getByRole("button", { name: /비슷한 레시피 \d+개 더 보기/ });
    if (await more.isVisible()) await more.click();
    await expect(part.locator("li summary")).toHaveCount(similar.length);
    await expect(part.locator("li summary").filter({ hasText: "버번 리키" })).toContainText("버번 위스키 대신 위스키");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath("similar.png"), fullPage: true });
    await ctx.close();
  });

  // AI 응답만 대역이고 저장과 다시 보기는 실제 BE·DB다.
  test("E17 못 먹는 것이 든 안주는 방금 받은 결과와 저장된 결과에서 모두 빠진다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e17", ["진", "토닉 워터", "보드카", "깔루아"]);
    const gin = ((await (await page.request.get("/api/homebar")).json()).ready as { id: number; nameKo: string; recommendable: boolean }[]).find((r) => r.nameKo === "진 토닉" && r.recommendable)!;
    await page.route("**/api/gemini", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cocktailId: gin.id, cocktailName: gin.nameKo, baseSpirit: "진", abv: "약 10%", foodPairing: "올리브, 견과류", bartenderMessage: "대역", tastingNote: "탄산: 있음", checkList: ["진 45ml"], method: ["섞는다"], relaxed: [], unverifiedDislikes: [] }) }));
    const food = page.locator("div").filter({ has: page.getByRole("heading", { name: "추천 안주" }) }).last();
    const ask = async (d: string[]) => {
      await page.goto("/homebar");
      await dislikes(page).getByText("바꾸기").click();
      for (const x of d) await dislikes(page).getByRole("button", { name: x }).click();
      const save = page.waitForResponse((r) => r.url().endsWith("/api/cocktails") && r.request().method() === "POST");
      await askAi(page).click();
      expect((await save).status()).toBeLessThan(300);
      await expect(page.getByText("내 홈바 재료로 골랐어요")).toBeVisible();
      return (await page.getByText(/^No\. \d+$/).innerText()).replace(/\D/g, "");
    };
    const oid = Number(await ask(["견과류"]));
    await expect(food).toContainText("올리브");
    await expect(food).not.toContainText("견과류");
    expect((await (await page.request.get(`/api/cocktails/${oid}`)).json()).foodName).toBe("올리브");
    await page.goto(`/cocktail/result/${oid}`);
    await expect(food).toContainText("올리브");
    await expect(food).not.toContainText("견과류");
    const none = Number(await ask(["견과류", "올리브"]));
    await expect(food).toContainText("못 먹는 것을 빼고 나니 권할 안주가 없어요.");
    await page.goto(`/cocktail/result/${none}`);
    await expect(food).toContainText("못 먹는 것을 빼고 나니 권할 안주가 없어요.");
    await ctx.close();
  });

  test("E15 추천을 누를 때 로그인이 풀려 있으면, 로그인하고 돌아와도 기분과 못 먹는 것이 남는다", async ({ browser }, info) => {
    const { ctx, page, email, pw } = await freshUser(browser, info.project.use as Record<string, unknown>, "e15", ["진", "토닉 워터", "보드카", "깔루아"]);
    await page.goto("/homebar");
    await dislikeNuts(page);
    await page.getByLabel("오늘 기분은 어때요? (선택)").fill("조용한 밤");
    await ctx.clearCookies();
    await askAi(page).click();
    await page.getByRole("link", { name: /^(다시 로그인|로그인하기)$/ }).first().click();
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(pw);
    await page.locator('input[type="password"]').press("Enter");
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(page.getByLabel("오늘 기분은 어때요? (선택)")).toHaveValue("조용한 밤");
    await expect(dislikes(page).getByText("못 먹는 것 · 견과류 빼는 중")).toBeVisible();
    await ctx.close();
  });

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

  test("E12 '자세히 고르기'는 집에서·내 홈바 재료로만·못 먹는 것을 채운 주문서를 연다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "today", ["진", "토닉 워터", "보드카", "깔루아"]);
    const sent: Record<string, unknown>[] = [];
    await page.route("**/api/gemini", (r) => { sent.push(r.request().postDataJSON().data); return r.fulfill({ status: 503, contentType: "application/json", body: "{}" }); });
    await page.goto("/homebar");
    await dislikeNuts(page);
    await page.getByRole("link", { name: "맛·도수까지 자세히 고르기" }).click();
    await expect(page).toHaveURL(/\/cocktail$/);
    await expect(page.getByRole("button", { name: /집에서 만들래요/ })).toHaveAttribute("aria-pressed", "true");
    await expect(only(page)).toBeChecked();
    await submit(page).click();
    await expect.poll(() => sent.length).toBe(1);
    expect([sent[0].homeBarOnly, sent[0].experienceLevel, sent[0].dislikes]).toEqual([true, "home_bar", ["견과류"]]);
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
    await page.goto("/homebar");
    const names: string[] = [];
    for (const button of [askAi(page), page.getByRole("button", { name: "다른 한 잔 부탁해요" })]) {
      const save = page.waitForResponse((r) => r.url().endsWith("/api/cocktails") && r.request().method() === "POST", { timeout: 60_000 });
      await button.click();
      expect((await save).status()).toBeLessThan(300);
      await expect(page.getByText("내 홈바 재료로 골랐어요")).toBeVisible();
      names.push((await page.getByRole("heading", { level: 1 }).innerText()).trim());
    }
    expect(names[0]).not.toBe(names[1]);
    for (const n of names) expect(ready).toContain(n);
    await page.screenshot({ path: info.outputPath("recommended.png"), fullPage: true });
    await expect(page).toHaveURL(/\/homebar$/);
    await page.getByRole("button", { name: "내 홈바로 돌아가기" }).click();
    await expect(askAi(page)).toBeVisible();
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
