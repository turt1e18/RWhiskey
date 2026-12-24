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
/** 전체 재료 목록이 닫혀 있으면 연다. */
async function openAll(page: Page) {
  const search = page.getByRole("searchbox", { name: "재료 찾기" });
  const open = page.getByRole("button", { name: "전체 재료에서 찾기" });
  await expect(search.or(open)).toBeVisible();
  if (await open.isVisible()) await open.click();
}
const check = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
/** 선반의 병을 누르고 "빼기"를 누른다. */
async function takeOff(page: Page, name: string) {
  await bottle(page, name).click();
  await page.getByRole("button", { name: `${name} 빼기` }).click();
}
async function pick(page: Page, name: string) {
  await openAll(page);
  await page.getByRole("searchbox", { name: "재료 찾기" }).fill(name);
  const done = saved(page);
  await check(page, name).click();
  return done;
}
const results = (page: Page) => page.locator("#homebar-results");
const card = (page: Page, name: string) => results(page).locator("li summary").filter({ hasText: name });
const bartender = async (page: Page) => { await page.goto("/cocktail"); await page.getByRole("button", { name: /집에서 만들래요/ }).click(); };
const only = (page: Page) => page.getByRole("checkbox", { name: "내 홈바 재료로만 추천" });
const askAi = (page: Page) => page.getByRole("button", { name: "한 잔 부탁해요", exact: true });
const bartenderRow = (page: Page) => page.getByRole("button", { name: /^바텐더에게 맡기기/ });
/** 기분을 적는 칸은 "바텐더에게 맡기기"를 눌러야 나온다. */
async function openAi(page: Page) { await expect(bartenderRow(page)).toBeVisible(); if (await bartenderRow(page).getAttribute("aria-expanded") === "false") await bartenderRow(page).click(); }
const aiNote = (page: Page) => page.locator("#homebar-ai-note");
const dislikes = (page: Page) => page.getByRole("group", { name: "못 먹는 것" });
const shelf = (page: Page) => page.getByRole("list", { name: "내 선반" });
const bottle = (page: Page, name: string) => shelf(page).getByRole("button", { name, exact: true });
const ghost = (page: Page, name: string) => shelf(page).getByRole("button", { name: `${name} 있어요`, exact: true });
const ownedNames = (page: Page) => shelf(page).locator("button[data-owned]").evaluateAll((b) => b.map((e) => e.getAttribute("aria-label")!));
/** 못 먹는 것 선택지는 접혀 있을 수 있다. */
async function openDislikes(page: Page) {
  const open = dislikes(page).getByRole("button", { name: /^(고르기|바꾸기|접기)$/ });
  await expect(open).toBeVisible();
  if (await open.getAttribute("aria-expanded") === "false") await open.click();
}
const dislikeNuts = async (page: Page) => { await openDislikes(page); await dislikes(page).getByRole("checkbox", { name: "견과류" }).click(); };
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
    await expect(results(page).getByRole("status")).toHaveText("병을 놓으면 만들 수 있는 잔이 여기에 나와요");

    for (const name of ["버번 위스키", "소다수"]) expect((await pick(page, name)).status()).toBe(200);
    await expect(card(page, "위스키 하이볼")).toBeVisible();
    const list = await (await page.request.get("/api/homebar")).json() as { oneMore: { name: string; recipes: unknown[] }[] };
    await expect(page.locator("label").filter({ hasText: /^라임 주스/ })).toHaveCount(0);
    await page.getByRole("searchbox", { name: "재료 찾기" }).fill("라임 주스");
    await expect(page.locator("label").filter({ hasText: "라임 주스" })).toContainText(`${list.oneMore.find((g) => g.name === "라임 주스")!.recipes.length}잔 더`);

    expect((await pick(page, "라임 주스")).status()).toBe(200);
    await card(page, "버번 리키").click();
    await expect(results(page).getByText("알레르기", { exact: true }).first()).toBeAttached();

    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 3개" })).toBeVisible();
    expect(await ownedNames(page)).toEqual(["버번 위스키", "라임 주스", "소다수"]);
    await ctx.close();
  });

  test("맛을 고르면 순서만 바뀌고 빠지는 잔은 없다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "taste", ["버번 위스키", "소다수", "라임 주스", "진저 에일", "콜라", "진", "보드카", "토닉 워터"]);
    await page.goto("/homebar");
    await results(page).getByRole("button", { name: /잔 더 보기/ }).waitFor();
    for (const more of [/잔 더 보기/, /비슷한 레시피 \d+개 더 보기/]) { const b = results(page).getByRole("button", { name: more }); if (await b.isVisible()) await b.click(); }
    const names = () => results(page).locator("li summary").allInnerTexts();
    await expect(results(page).locator("li summary").first()).toBeVisible();
    const before = await names();
    await page.getByLabel("어떤 맛을 먼저 볼까요?").selectOption({ label: "상큼하게" });
    const after = await names();
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
    await ctx.close();
  });

  test("E11 목록에 없는 술을 이름과 종류로 더하면 그 종류의 레시피에 쓰이고, 새로고침해도 남고, 뺄 수 있다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e11", ["토닉 워터"]);
    await page.goto("/homebar");
    await page.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    const add = async (name: string, kind: string) => {
      await page.getByRole("searchbox", { name: "재료 찾기" }).fill(name);
      await expect(page.getByText(/그 이름의 재료가 없어요/)).toBeVisible();
      await page.getByRole("button", { name: "목록에 없는 술 직접 적기" }).click();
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
    await bottle(page, "지평 막걸리").click();
    await expect(page.getByText("지평 막걸리 (레시피 없음)")).toBeVisible();
    await expect(bartenderRow(page)).toHaveCount(0);
    await add("봄베이 사파이어", "진");
    await expect(card(page, "진 토닉").first()).toBeVisible();
    // 고를 칵테일이 하나뿐이면 추천 횟수를 쓰게 하지 않고 이유를 알려 준다.
    await expect(bartenderRow(page)).toHaveCount(0);
    await expect(aiNote(page)).toContainText("AI가 고를 수 있는 것은 1잔이에요. 2잔부터 골라 드려요.");
    await page.screenshot({ path: info.outputPath("bottles.png"), fullPage: true });

    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 3개" })).toBeVisible();
    expect(await ownedNames(page)).toEqual(["토닉 워터", "봄베이 사파이어", "지평 막걸리"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    await page.getByRole("button", { name: "목록에 없는 술 직접 적기" }).click();
    await page.getByLabel("술 이름").fill(" 봄베이  사파이어 ");
    await expect(page.getByText("이미 추가한 술이에요.")).toBeVisible();
    await page.getByRole("button", { name: "닫기", exact: true }).click();
    const done = saved(page);
    await takeOff(page, "봄베이 사파이어");
    expect((await done).status()).toBe(200);
    await expect(card(page, "진 토닉")).toHaveCount(0);
    await ctx.close();
  });

  test("E19 로그인하지 않고 들어오면 로그인 안내가 뜨고 불러오는 중에 멈추지 않는다", async ({ browser }, info) => {
    const keys = ["viewport", "userAgent", "deviceScaleFactor", "isMobile", "hasTouch", "locale"];
    const project = info.project.use as Record<string, unknown>;
    const ctx = await browser.newContext({ ...Object.fromEntries(keys.filter((k) => k in project).map((k) => [k, project[k]])), storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto("/homebar");
    const modal = page.getByRole("dialog", { name: "로그인이 필요해요" });
    await expect(modal).toBeVisible();
    await expect(modal.getByText("로그인하기")).toBeVisible();
    await ctx.close();
  });

  test("E20 못 먹는 것은 새로고침해도 남고, 다른 계정에는 옮겨 가지 않는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e20", ["진", "토닉 워터"]);
    await page.goto("/homebar");
    await dislikeNuts(page);
    await expect(dislikes(page).getByText("견과류 빼는 중")).toBeVisible();
    await page.reload();
    // 다시 오면 선택지는 접혀 있어도 고른 값과 라벨 안내는 보인다.
    await expect(dislikes(page).getByText("견과류 빼는 중")).toBeVisible();
    await expect(dislikes(page).getByRole("checkbox", { name: "견과류" })).toHaveCount(0);
    await expect(page.getByText("재료에 표시된 것만 걸러지니 제품 라벨도 꼭 확인하세요.")).toBeVisible();
    await dislikes(page).getByRole("button", { name: "바꾸기" }).click();
    await expect(dislikes(page).getByRole("checkbox", { name: "견과류" })).toBeChecked();
    await ctx.close();
    const other = await freshUser(browser, info.project.use as Record<string, unknown>, "e20b", ["진"]);
    await other.page.goto("/homebar");
    await expect(dislikes(other.page).getByText("아직 안 골랐어요")).toBeVisible();
    await other.ctx.close();
  });

  test("E21 저장이 실패한 채 앱 안의 다른 화면으로 가도 마지막 변경을 보낸다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e21", ["진", "토닉 워터"]);
    await page.goto("/homebar");
    await page.route("**/api/homebar/items", (r) => r.fulfill({ status: 500, body: "{}" }));
    await takeOff(page, "토닉 워터");
    await expect(page.getByText("마지막 변경을 저장하지 못했어요.")).toBeVisible();
    await page.unroute("**/api/homebar/items");
    const done = saved(page);
    await page.getByRole("link", { name: "메인으로" }).click();
    expect((await done).status()).toBe(200);
    await page.goto("/homebar");
    expect(await ownedNames(page)).toEqual(["진"]);
    await ctx.close();
  });

  test("E22 다시 보내도 안 되는 저장 오류는 목록을 새로 받아 고를 수 있는 것만 다시 저장한다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e22", ["진"]);
    await page.goto("/homebar");
    await page.route("**/api/homebar/items", (r) => r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "저장할 수 없는 재료가 있습니다." }) }));
    await page.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    await page.getByRole("group", { name: "술", exact: true }).getByRole("checkbox", { name: "보드카", exact: true }).click();
    const fix = page.getByRole("button", { name: "목록 새로 받고 다시 저장" });
    await expect(fix).toBeVisible();
    await expect(page.getByRole("button", { name: /^다시 시도$/ })).toHaveCount(0);
    await page.unroute("**/api/homebar/items");
    const done = saved(page);
    await fix.click();
    expect((await done).status()).toBe(200);
    await expect(fix).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 2개" })).toBeVisible();
    expect((await ownedNames(page)).sort()).toEqual(["보드카", "진"]);
    await ctx.close();
  });

  test("E23 연결이 끊기면 그렇게 알리고, 연결되면 저절로 다시 저장한다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e23", ["진", "토닉 워터"]);
    await page.goto("/homebar");
    await expect(page.getByRole("heading", { name: "가진 재료 2개" })).toBeVisible();
    await ctx.setOffline(true);
    await takeOff(page, "토닉 워터");
    await expect(page.getByText("인터넷 연결이 끊겨 저장하지 못했어요.")).toBeVisible();
    const done = saved(page);
    await ctx.setOffline(false);
    expect((await done).status()).toBe(200);
    await expect(page.getByText("인터넷 연결이 끊겨")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 1개" })).toBeVisible();
    expect(await ownedNames(page)).toEqual(["진"]);
    await ctx.close();
  });

  test("E24 다른 탭에서 바꾼 재료는 이 탭으로 돌아오면 보이고, 덮어쓰지 않는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e24", ["진"]);
    await page.goto("/homebar");
    const other = await ctx.newPage();
    await other.goto("/homebar");
    const done = saved(other);
    await other.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    await other.getByRole("group", { name: "술", exact: true }).getByRole("checkbox", { name: "보드카", exact: true }).click();
    expect((await done).status()).toBe(200);
    await other.close();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("heading", { name: "가진 재료 2개" })).toBeVisible();
    expect((await ownedNames(page)).sort()).toEqual(["보드카", "진"]);
    await ctx.close();
  });

  test("E18 선반의 병을 눌러 빼고, 전체 재료는 기본 종류를 먼저 보이며 완료 버튼에 결과를 알린다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e18", ["버번 위스키", "소다수"]);
    await page.goto("/homebar");
    const done = saved(page);
    await takeOff(page, "소다수");
    expect((await done).status()).toBe(200);
    await expect(page.getByRole("heading", { name: "가진 재료 1개" })).toBeVisible();
    await page.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    const spirits = page.getByRole("group", { name: "술", exact: true });
    await expect(spirits.getByRole("checkbox", { name: "위스키", exact: true })).toBeVisible();
    await expect(spirits.getByRole("checkbox", { name: "듀어스" })).toHaveCount(0);
    const brands = page.getByText(/^상표로 고르기/);
    await brands.click();
    await expect(page.getByRole("group", { name: "술 상표" }).getByRole("checkbox", { name: "듀어스" })).toBeVisible();
    const finish = page.getByRole("button", { name: "완료, 1개 골랐어요" });
    await expect(finish).toBeVisible();
    await page.screenshot({ path: info.outputPath("panel.png"), fullPage: true });
    const added = saved(page);
    await spirits.getByRole("checkbox", { name: "진", exact: true }).click();
    expect((await added).status()).toBe(200);
    await expect(page.getByRole("button", { name: "완료, 2개 골랐어요" })).toBeInViewport();
    await page.getByRole("button", { name: "완료, 2개 골랐어요" }).click();
    expect((await ownedNames(page)).sort()).toEqual(["버번 위스키", "진"]);
    await ctx.close();
  });

  test("E29 첫 화면에서 몇 잔인지 보이고, 재료를 더하고 빼도 선반 아래가 밀리지 않으며, 많으면 접힌다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e29", ["위스키", "소다수", "라임 주스", "진", "토닉 워터", "보드카", "깔루아"]);
    await page.goto("/homebar");
    await expect(results(page).getByRole("status")).toHaveText(/^지금 \d+잔 만들 수 있어요$/);
    await expect(results(page).getByRole("status")).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("top.png") });
    await openAll(page);
    const search = page.getByRole("searchbox", { name: "재료 찾기" });
    // 화면이 아니라 문서 안의 자리를 잰다.
    const top = () => search.evaluate((e) => Math.round(e.getBoundingClientRect().top + window.scrollY));
    const before = await top();
    for (const name of ["데킬라", "소주", "코냑"]) {
      const done = saved(page);
      await page.getByRole("group", { name: "술", exact: true }).getByRole("checkbox", { name, exact: true }).click();
      expect((await done).status()).toBe(200);
      expect(await top()).toBe(before);
    }
    // 열 가지면 마지막에 놓은 여덟 병만 보이고, 모두 볼 수 있다.
    expect(await ownedNames(page)).toHaveLength(8);
    expect((await ownedNames(page)).slice(-3)).toEqual(["데킬라", "소주", "코냑"]);
    let done = saved(page);
    await takeOff(page, "소주");
    expect((await done).status()).toBe(200);
    expect(await top()).toBe(before);
    done = saved(page);
    await page.getByRole("button", { name: "되돌리기" }).click();
    expect((await done).status()).toBe(200);
    await page.getByRole("button", { name: "10개 모두 보기" }).click();
    expect(await ownedNames(page)).toHaveLength(10);
    await page.screenshot({ path: info.outputPath("whole.png"), fullPage: true });
    await page.getByRole("button", { name: "선반 접기" }).click();
    expect(await ownedNames(page)).toHaveLength(8);
    await ctx.close();
  });

  test("E30 흐린 병을 누르면 바로 놓이고 취소할 수 있으며, 묶은 이름은 종류를 고르게 한다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e30", ["진", "라임 주스", "콜라", "소다수"]);
    type Bar = { oneMore: { name: string; options: { id: number; name: string }[]; recipes: { nameKo: string }[] }[] };
    const bar = await (await page.request.get("/api/homebar")).json() as Bar;
    // 가장 많이 느는, 종류를 묻지 않는 재료로 시험한다.
    const one = bar.oneMore.filter((g) => g.options.length === 1).sort((a, b) => b.recipes.length - a.recipes.length)[0], whisky = bar.oneMore.find((g) => g.name === "위스키")!;
    expect(whisky.options.length).toBeGreaterThan(1);
    await page.goto("/homebar");
    await expect(page.getByRole("heading", { name: "가진 재료 4개" })).toBeVisible();
    // 묶음 이름이 "럼"이어도 필요한 것이 하나면 그 이름으로 보인다.
    const oneName = one.options[0].name;
    await expect(ghost(page, "위스키")).toContainText(`최대 ${whisky.recipes.length}잔`);
    await expect(shelf(page).getByRole("button")).toHaveCount(10);
    await expect(ghost(page, oneName)).toContainText(`${one.recipes.length}잔 더`);
    await page.screenshot({ path: info.outputPath("ghosts.png") });

    let done = saved(page);
    await ghost(page, oneName).focus();
    await page.keyboard.press("Enter");
    expect((await done).status()).toBe(200);
    await expect(page.getByText(new RegExp(`^${oneName} 재료를 놓았어요\\. .+ 만들 수 있어요\\.$`))).toBeVisible();
    await expect(bottle(page, oneName)).toBeFocused();
    await expect(ghost(page, oneName)).toHaveCount(0);
    const rest = results(page).getByRole("button", { name: /잔 더 보기/ }).first();
    if (await rest.isVisible()) await rest.click();
    await expect(card(page, one.recipes[0].nameKo).first()).toBeVisible();
    done = saved(page);
    await page.getByRole("button", { name: "취소", exact: true }).click();
    expect((await done).status()).toBe(200);
    await expect(ghost(page, oneName)).toBeVisible();
    expect(await ownedNames(page)).not.toContain(oneName);

    await ghost(page, "위스키").click();
    expect(await ownedNames(page)).toHaveLength(4);
    const kinds = page.getByRole("group", { name: "가진 위스키 종류" });
    await page.screenshot({ path: info.outputPath("kinds.png") });
    done = saved(page);
    await kinds.getByRole("button", { name: "버번 위스키" }).click();
    expect((await done).status()).toBe(200);
    await expect(page.getByText(/^버번 위스키 재료를 놓았어요\./)).toBeVisible();

    // 저장이 안 되면 놓았다고 말하지 않는다.
    await page.route("**/api/homebar/items", (r) => r.fulfill({ status: 500, body: "{}" }));
    await ghost(page, oneName).click();
    await expect(page.getByText(`${oneName} 재료를 저장하지 못했어요.`)).toBeVisible();
    await page.unroute("**/api/homebar/items");
    done = saved(page);
    await page.getByRole("button", { name: "다시 시도" }).click();
    expect((await done).status()).toBe(200);
    await page.reload();
    await expect(page.getByRole("heading", { name: "가진 재료 6개" })).toBeVisible();
    await ctx.close();
  });

  test("E3 저장에 실패하면 고른 재료를 남기고, 다시 시도하면 저장된다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e3");
    await page.goto("/homebar");
    await openAll(page);
    await page.getByRole("searchbox", { name: "재료 찾기" }).fill("진");
    await page.route("**/api/homebar/items", (r) => r.abort());
    const gin = check(page, "진");
    await gin.click();
    await expect(page.getByRole("alert").filter({ hasText: "저장하지 못했어요" })).toBeVisible();
    await expect(gin).toBeChecked();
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
    const chips = page.getByRole("group", { name: "술", exact: true }).getByRole("checkbox");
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
    await page.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    await ctx.clearCookies();
    await page.getByRole("searchbox", { name: "재료 찾기" }).fill("토닉 워터");
    await check(page, "토닉 워터").click();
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
    await page.getByRole("button", { name: "전체 재료에서 찾기" }).click();
    await expect(page.getByRole("group", { name: "술" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const small = await page.locator("main button:visible, main summary:visible, main select:visible, main label:visible, main input[type=search]:visible").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
    expect(small).toEqual([]);
    const chip = check(page, "보드카");
    await chip.focus();
    const done = saved(page);
    await page.keyboard.press("Space");
    expect((await done).status()).toBe(200);
    await page.screenshot({ path: info.outputPath("homebar.png"), fullPage: true });
    await ctx.close();
  });
});

test.describe("HB 칵테일 추천 연결", () => {
  test("E25 메인: 집에서 만들기 묶음이 보이고, 넓은 화면의 계정 메뉴는 Esc와 바깥 누르기로 닫힌다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e25");
    // 늦게 뜬 공지를 닫는 클릭이 메뉴의 "바깥 누르기"가 되지 않게 미리 본 것으로 둔다.
    await page.addInitScript(() => localStorage.setItem("rw-notice-seen", "1"));
    await page.goto("/main");
    await expect(page.locator("#hero").getByRole("group", { name: "집에서 만들기" }).getByRole("link")).toHaveCount(2);
    const menu = page.getByRole("button", { name: /계정 메뉴$/ });
    if (await menu.isVisible()) {
      const leave = page.getByRole("link", { name: "회원 탈퇴" }).filter({ visible: true });
      await expect(leave).toHaveCount(0);
      await menu.focus();
      await page.keyboard.press("Enter");
      await expect(leave).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(leave).toHaveCount(0);
      await expect(menu).toBeFocused();
      await menu.click();
      await page.getByRole("button", { name: "로그아웃" }).filter({ visible: true }).click();
      await expect(page.getByRole("group", { name: "로그아웃 확인" })).toBeVisible();
      await page.screenshot({ path: info.outputPath("menu.png") });
      await page.getByRole("heading", { name: /오늘의 위스키와 칵테일을/ }).click();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath("main.png") });
    await menu.or(page.getByRole("button", { name: "메뉴 열기" })).filter({ visible: true }).click();
    await page.getByRole("link", { name: "회원 탈퇴" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/account\/withdraw$/);
    await ctx.close();
  });

  test("E26 메인: 낮은 휴대폰에서도 메뉴 끝까지 내려가고, 로그인 전에만 로그인 안내가 보인다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e26");
    const hint = page.getByText("추천과 레시피는 로그인한 뒤에 볼 수 있어요.");
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/main");
    await page.getByRole("button", { name: "메뉴 열기" }).click();
    const leave = page.getByRole("dialog", { name: "메뉴" }).getByRole("link", { name: "회원 탈퇴" });
    await leave.scrollIntoViewIfNeeded();
    await expect(leave).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("dialog", { name: "메뉴" }).getByRole("button", { name: "로그아웃" })).toBeInViewport({ ratio: 1 });
    await expect(hint).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("menu-end.png") });
    await ctx.clearCookies();
    await page.reload();
    await expect(hint).toBeVisible();
    await page.screenshot({ path: info.outputPath("guest.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.locator("#hero").getByRole("link", { name: "로그인하기" }).click();
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });

  test("E13 메인 버튼으로 들어가면 흔한 재료부터 보이고, 하이볼 버튼도 남는다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e13");
    await page.goto("/main");
    await expect(page.getByRole("link", { name: "하이볼 레시피 찾기" }).first()).toHaveAttribute("href", "/highball");
    await page.screenshot({ path: info.outputPath("main.png") });
    await page.getByRole("link", { name: "집에 있는 술로 만들기" }).first().click();
    await expect(page.getByRole("heading", { name: "집에 있는 술부터 눌러 주세요" })).toBeVisible();
    await expect(shelf(page).getByRole("button", { name: / 있어요$/ })).toHaveCount(10);
    await page.screenshot({ path: info.outputPath("start.png"), fullPage: true });
    for (const name of ["진", "토닉 워터"]) {
      const done = saved(page);
      await ghost(page, name).click();
      expect((await done).status()).toBe(200);
    }
    await expect(card(page, "진 토닉").first()).toBeVisible();
    await openAll(page);
    await expect(page.locator("#homebar-list")).toBeFocused();
    await page.getByRole("button", { name: /^완료, / }).click();
    await expect(results(page)).toBeFocused();
    expect((await ownedNames(page)).sort()).toEqual(["진", "토닉 워터"]);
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
    for (const more of [/잔 더 보기/]) { const b = results(page).getByRole("button", { name: more }); if (await b.isVisible()) await b.click(); }
    await expect(results(page).locator("li summary")).toHaveCount(bar.ready.length - bad.length);
    await openAi(page);
    await page.getByLabel("오늘 기분은 어때요? (선택)").fill("비 와서 좀 쉬고 싶어");
    await page.screenshot({ path: info.outputPath("ask.png"), fullPage: true });
    await askAi(page).click();
    await expect(page.getByRole("region", { name: "바텐더에게 맡기기" }).getByRole("alert")).toBeVisible();
    expect([sent[0].dislikes, sent[0].currentMood, sent[0].homeBarOnly]).toEqual([["견과류"], "비 와서 좀 쉬고 싶어", true]);
    await expect(page.getByLabel("오늘 기분은 어때요? (선택)")).toHaveValue("비 와서 좀 쉬고 싶어");
    await expect(dislikes(page).getByText("못 먹는 것 견과류 빼는 중")).toBeVisible();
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
    await expect(aiNote(page)).toHaveText(`AI가 칵테일 ${choices}잔 중에서 기분을 참고해 골라요. 추천 1회를 써요.`);
    await openAi(page);
    await page.getByText(`왜 ${choices}잔 중에서만 고르나요?`).click();
    await expect(page.getByText(`하이볼 전용 레시피 ${highballs}잔, 무알콜 ${softs}잔, 비슷한 술로 만드는 ${similar.length}잔은 AI가 고르지 않아요.`)).toBeVisible();
    // 위에서부터 내 재료·설정 → 결과 제목 → AI → 잔 순이다.
    const ys = await Promise.all([page.locator("#homebar-items"), results(page).getByRole("status"), page.locator("#homebar-ai"), results(page).locator("li summary").first()].map(async (l) => (await l.boundingBox())!.y));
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
      await openDislikes(page);
      for (const x of d) await dislikes(page).getByRole("checkbox", { name: x }).click();
      await openAi(page);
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
    // 못 먹는 것은 기억되므로 견과류는 이미 골라져 있고 올리브만 더한다.
    const none = Number(await ask(["올리브"]));
    await expect(food).toContainText("못 먹는 것을 빼고 나니 권할 안주가 없어요.");
    await page.goto(`/cocktail/result/${none}`);
    await expect(food).toContainText("못 먹는 것을 빼고 나니 권할 안주가 없어요.");
    await ctx.close();
  });

  test("E15 추천을 누를 때 로그인이 풀려 있으면, 로그인하고 돌아와도 기분과 못 먹는 것이 남는다", async ({ browser }, info) => {
    const { ctx, page, email, pw } = await freshUser(browser, info.project.use as Record<string, unknown>, "e15", ["진", "토닉 워터", "보드카", "깔루아"]);
    await page.goto("/homebar");
    await dislikeNuts(page);
    await openAi(page);
    await page.getByLabel("오늘 기분은 어때요? (선택)").fill("조용한 밤");
    await ctx.clearCookies();
    await askAi(page).click();
    await page.getByRole("link", { name: /^(다시 로그인|로그인하기)$/ }).first().click();
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(pw);
    await page.locator('input[type="password"]').press("Enter");
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(page.getByLabel("오늘 기분은 어때요? (선택)")).toHaveValue("조용한 밤");
    await expect(dislikes(page).getByText("못 먹는 것 견과류 빼는 중")).toBeVisible();
    await ctx.close();
  });

  // AI 응답만 대역이고 재료·레시피·저장은 실제 BE·DB다.
  test("E27 AI 결과에서 뒤로 가면 홈바로 오고, 앞으로·새로고침에도 추천을 다시 부르지 않으며, 본 잔은 다음 추천에서 뺀다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e27", ["진", "토닉 워터", "보드카", "깔루아"]);
    const pool = ((await (await page.request.get("/api/homebar")).json()).ready as { id: number; nameKo: string; recommendable: boolean; swaps: unknown[] }[]).filter((r) => r.recommendable && !r.swaps.length);
    expect(pool.length).toBeGreaterThan(1);
    const sent: { excludeIds?: number[]; currentMood: string }[] = [];
    let fail = false;
    await page.route("**/api/gemini", async (r) => {
      const d = r.request().postDataJSON().data; sent.push(d);
      if (fail) return r.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      const next = pool.find((x) => !(d.excludeIds ?? []).includes(x.id))!;
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cocktailId: next.id, cocktailName: next.nameKo, baseSpirit: "진", abv: "약 10%", foodPairing: "", bartenderMessage: "대역", tastingNote: "탄산: 있음", checkList: ["진 45ml", "라임 1조각 (선택)"], method: ["섞는다"], relaxed: [], unverifiedDislikes: [] }) });
    });
    const mood = page.getByLabel("오늘 기분은 어때요? (선택)");
    const result = page.getByText("내 홈바 재료로 골랐어요");
    const name = page.getByRole("heading", { level: 1 });
    await page.goto("/main");
    await page.goto("/homebar");

    // 실패하면 홈바로 돌아와 기분을 남기고 알린다.
    await openAi(page);
    await mood.fill("조용한 밤");
    fail = true;
    await askAi(page).click();
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(page.locator("section").filter({ has: askAi(page) }).getByRole("alert")).toBeVisible();
    await expect(mood).toHaveValue("조용한 밤");
    fail = false; sent.length = 0;

    await askAi(page).click();
    await expect(result).toBeVisible();
    await expect(page).toHaveURL(/\/homebar\?pick$/);
    await expect(name).toHaveText(pool[0].nameKo);
    await expect(page.getByText("만들기 전에 꼭 확인하세요")).toBeVisible();
    await expect(page.getByText(/바텐더에게 알레르기를/)).toHaveCount(0);
    await expect(page.getByText("1조각 (선택)")).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(mood).toHaveValue("조용한 밤");
    await expect(page.getByRole("heading", { name: "가진 재료 4개" })).toBeVisible();
    await expect(askAi(page)).toBeInViewport();
    await expect(aiNote(page)).toContainText("이미 추천한 1잔은 빼고 골라요.");
    await page.screenshot({ path: info.outputPath("back.png") });
    await page.goForward();
    await expect(name).toHaveText(pool[0].nameKo);
    await page.reload();
    await expect(name).toHaveText(pool[0].nameKo);
    await expect(result).toBeVisible();
    await page.getByRole("button", { name: "내 홈바로 돌아가기" }).click();
    await expect(page).toHaveURL(/\/homebar$/);
    await expect(mood).toHaveValue("조용한 밤");
    await page.getByRole("button", { name: "방금 추천받은 잔 다시 보기" }).click();
    await expect(name).toHaveText(pool[0].nameKo);
    await page.goBack();
    expect(sent.length).toBe(1);

    // 남은 잔을 모두 받으면 횟수를 쓰지 않고 알리고, 원하면 다시 넣는다.
    for (let i = 1; i < pool.length; i++) {
      await askAi(page).click();
      await expect(name).toHaveText(pool[i].nameKo);
      expect(sent[i]).toMatchObject({ excludeIds: pool.slice(0, i).map((r) => r.id), currentMood: "조용한 밤" });
      await page.goBack();
      await expect(askAi(page)).toBeVisible();
    }
    await expect(aiNote(page)).toContainText(`${pool.length}잔을 모두 추천해 드렸어요.`);
    await expect(askAi(page)).toBeDisabled();
    await page.screenshot({ path: info.outputPath("all-seen.png") });
    await page.getByRole("button", { name: "추천한 잔도 다시 넣기" }).click();
    await expect(askAi(page)).toBeEnabled();
    expect(sent.length).toBe(pool.length);
    await page.goBack();
    await expect(page).toHaveURL(/\/main$/);
    await ctx.close();
  });

  test("E28 뺀 재료는 되돌릴 수 있고 초점이 남으며, 마지막 재료를 빼면 다시 고를 수 있다", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e28", ["진", "토닉 워터"]);
    const csrf = (await ctx.cookies()).find((c) => c.name === "XSRF-TOKEN")?.value ?? "";
    const owned = (await (await page.request.get("/api/homebar")).json()) as { owned: number[]; ingredients: { id: number; name: string }[] };
    const gin = owned.ingredients.find((i) => i.name === "진")!.id;
    expect((await page.request.put("/api/homebar/items", { data: { ingredientIds: owned.owned, bottles: [{ name: "봄베이 사파이어", ingredientId: gin }, { name: "지평 막걸리", ingredientId: null }] }, headers: { "X-XSRF-TOKEN": csrf } })).status()).toBe(200);
    await page.goto("/homebar");
    const chipOf = (n: string) => bottle(page, n);
    await expect(chipOf("봄베이 사파이어")).toBeVisible();
    const before = await ownedNames(page);
    for (const n of ["봄베이 사파이어", "토닉 워터"]) {
      const at = before.indexOf(n);
      let done = saved(page);
      await chipOf(n).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: `${n} 빼기` }).press("Enter");
      expect((await done).status()).toBe(200);
      await expect(chipOf(n)).toHaveCount(0);
      await expect(page.getByText(`${n} 재료를 뺐어요.`)).toBeVisible();
      const rest = before.filter((x) => x !== n);
      await expect(chipOf(rest[Math.min(at, rest.length - 1)])).toBeFocused();
      if (n === "토닉 워터") await page.screenshot({ path: info.outputPath("undo.png") });
      done = saved(page);
      await page.getByRole("button", { name: "되돌리기" }).click();
      expect((await done).status()).toBe(200);
      await expect(chipOf(n)).toBeFocused();
      expect(await ownedNames(page)).toEqual(before);
    }
    await page.reload();
    await expect(chipOf("진")).toBeVisible();
    expect(await ownedNames(page)).toEqual(before);
    await chipOf("봄베이 사파이어").click();
    await expect(page.getByText(/^봄베이 사파이어 \(진\)/)).toBeVisible();
    await chipOf("봄베이 사파이어").click();
    for (const n of before) await takeOff(page, n);
    await expect(ghost(page, "위스키")).toBeVisible();
    const last = saved(page);
    await page.getByRole("button", { name: "되돌리기" }).click();
    expect((await last).status()).toBe(200);
    expect(await ownedNames(page)).toEqual([before.at(-1)]);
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
    await openAi(page);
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
    await openAi(page);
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
    await expect(page).toHaveURL(/\/homebar\?pick$/);
    await page.getByRole("button", { name: "내 홈바로 돌아가기" }).click();
    await expect(page).toHaveURL(/\/homebar$/);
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
