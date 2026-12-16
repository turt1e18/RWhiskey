import { test, expect, request as pwRequest, type Browser, type Page } from "@playwright/test";
import { BE_URL, newPassword, verifyEmailInSession } from "./support/accounts";
import { TAG, re, removeEntries, saveNew, warm } from "./support/ui";

// 출석·업적(/achievements, 알림). 실제 FE(localhost:3000)→BE→DB. 업적이 0부터 시작하도록 매번 새 계정을 만든다.
// 메일 수신만 Redis 시험 코드로 대신한다.
async function freshUser(browser: Browser, project: Record<string, unknown>, tag: string) {
  const email = `m4qa-ach-${tag}-${Date.now()}@example.test`;
  const pw = newPassword();
  const be = await pwRequest.newContext({ baseURL: BE_URL });
  await verifyEmailInSession(be, email);
  const res = await be.post("/api/auth/signup", { data: { email, pw, name: `QA 업적 ${tag}`, agreedRequired: true, adultConfirmed: true } });
  expect(res.ok(), `signup status ${res.status()}`).toBeTruthy();
  await be.dispose();
  const keys = ["viewport", "userAgent", "deviceScaleFactor", "isMobile", "hasTouch", "locale"];
  const ctx = await browser.newContext({ ...Object.fromEntries(keys.filter((k) => k in project).map((k) => [k, project[k]])), storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  expect((await page.request.post("/api/auth/login", { data: { email, pw } })).ok()).toBeTruthy();
  return { ctx, page };
}

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });

async function closeNotice(page: Page) {
  const notice = page.getByRole("button", { name: "확인 및 닫기" });
  if (await notice.waitFor({ timeout: 3000 }).then(() => true, () => false)) await notice.click();
}

test.beforeAll(async ({ request }) => { test.setTimeout(300_000); await warm(request, ["/main", "/achievements", "/notes/new", "/notes/lounge/1"]); });

test.describe("AC 출석·업적", () => {
  test("E1 가입·로그인 → 알림 1회 → 업적판 첫걸음 표시 → 새로고침해도 알림 없음", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e1");
    const sync = page.waitForResponse((r) => r.url().endsWith("/api/achievements/sync"));
    await page.goto("/main");
    expect((await sync).status()).toBe(200);
    await expect(toast(page, "업적 달성: 입장")).toBeVisible();
    await expect(toast(page, "업적 달성: 첫 방문")).toBeVisible();
    await closeNotice(page);

    await page.goto("/achievements");
    await expect(page.getByRole("heading", { name: "나의 바 기록" })).toBeVisible();
    await expect(page.getByRole("button", { name: /첫걸음/ })).toHaveAttribute("aria-pressed", "true");
    const join = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "입장" }) });
    await expect(join.getByText(/받음/).first()).toBeVisible();
    await expect(page.getByText(/전체 달성률/)).toBeVisible();
    await expect(page.getByText("1일", { exact: true })).toBeVisible(); // 연속 방문 1일
    await expect(toast(page, /업적 달성/)).toHaveCount(0); // 이미 알린 업적은 다시 알리지 않는다

    await page.reload();
    await expect(page.getByRole("heading", { name: "입장" })).toBeVisible();
    await page.waitForTimeout(2500);
    await expect(toast(page, /업적 달성/)).toHaveCount(0);
    await ctx.close();
  });

  test("E2 노트 저장 → 첫 기록 알림 → 업적판 갱신, 다시 알리지 않음", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e2");
    const ids: number[] = [];
    await page.goto("/notes/new");
    await expect(toast(page, "업적 달성: 입장")).toBeVisible();
    await page.getByLabel("위스키 이름").fill(`${TAG} 업적 첫 기록`);
    await page.getByLabel(/한 잔의 메모/).fill(`${TAG} 업적 메모`);
    await saveNew(page, ids);
    await expect(toast(page, "업적 달성: 첫 기록")).toBeVisible({ timeout: 20_000 });

    await page.goto("/achievements");
    const first = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "첫 기록" }) });
    await expect(first.getByText(/받음/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^첫걸음/ })).toContainText(/\b3\//); // 입장·첫 방문·첫 기록
    await page.reload();
    await page.waitForTimeout(2500);
    await expect(toast(page, "업적 달성: 첫 기록")).toHaveCount(0);
    await removeEntries(page.request, ids);
    await ctx.close();
  });

  test("E3 다른 계정 공개 글 좋아요 → 첫 응원 알림", async ({ browser }, info) => {
    const project = info.project.use as Record<string, unknown>;
    const owner = await freshUser(browser, project, "e3o");
    const made = await owner.page.request.post("/api/tasting-entries", {
      data: { clientKey: crypto.randomUUID(), status: "TASTED", whiskeyName: `${TAG} 업적 공개 글`, whiskeyNameEn: null, tastedOn: null, serving: null,
        memo: `${TAG} 공개 메모`, nose: null, palate: null, finish: null, rating: null, visibility: "PUBLIC" },
    });
    expect(made.ok(), `create status ${made.status()}`).toBeTruthy();
    const entry = (await made.json()) as { id: number };
    // 글쓴이가 먼저 한 번 방문해 가입·첫 기록 등 4개를 받는다(4개 이상은 한 줄로 묶인다).
    await owner.page.goto("/main");
    await expect(toast(owner.page, "업적 4개를 받았어요")).toBeVisible();

    const fan = await freshUser(browser, project, "e3f");
    await fan.page.goto(`/notes/lounge/${entry.id}`);
    await expect(toast(fan.page, "업적 달성: 입장")).toBeVisible();
    const like = fan.page.getByRole("button", { name: new RegExp(re(`${TAG} 업적 공개 글`).source + " 글 .*좋아요") });
    const put = fan.page.waitForResponse((r) => r.url().endsWith(`/api/tasting-entries/${entry.id}/like`) && r.request().method() === "PUT");
    await like.click();
    expect((await put).status()).toBeLessThan(300);
    await expect(toast(fan.page, "업적 달성: 첫 응원")).toBeVisible({ timeout: 20_000 });

    // 받은 쪽은 다음 방문 때 알림을 받는다.
    await owner.page.goto("/achievements");
    await expect(toast(owner.page, "업적 달성: 첫 공감")).toBeVisible({ timeout: 20_000 });
    const got = owner.page.getByRole("listitem").filter({ has: owner.page.getByRole("heading", { name: "첫 공감" }) });
    await expect(got.getByText(/받음/).first()).toBeVisible();
    await removeEntries(owner.page.request, [entry.id]);
    await fan.ctx.close(); await owner.ctx.close();
  });

  test("E4 업적 API 실패 → 안내·다시 시도, 다른 화면은 그대로", async ({ browser }, info) => {
    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e4");
    let fail = true;
    await page.route("**/api/achievements**", (route) => fail ? route.fulfill({ status: 503, body: "{}" }) : route.fallback());
    await page.goto("/main");
    await closeNotice(page);
    const menu = page.getByRole("button", { name: "메뉴 열기" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("link", { name: "내 업적" }).filter({ visible: true }).first().click(); // 메인 진입점으로 들어간다
    await expect(page).toHaveURL(/\/achievements$/);
    await expect(page.getByRole("alert").filter({ hasText: "업적을 불러오지 못했어요" })).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "다시 시도" }).click();
    await expect(page.getByRole("heading", { name: "입장" })).toBeVisible();
    await expect(toast(page, "업적 달성: 입장")).toBeVisible(); // 실패 동안 못 알린 업적은 다음 동기화에 알린다
    await ctx.close();
  });

  test("E5 비로그인 안내, 숨은 업적, 화면 넘침·누름 영역", async ({ browser }, info) => {
    const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const ap = await anon.newPage();
    await ap.goto("/achievements");
    await expect(ap.getByRole("link", { name: "로그인하러 가기" })).toBeVisible();
    await anon.close();

    const { ctx, page } = await freshUser(browser, info.project.use as Record<string, unknown>, "e5");
    await page.goto("/achievements");
    await page.getByRole("button", { name: /숨은 업적/ }).click();
    await expect(page.getByRole("heading", { name: "???" }).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "가로 넘침").toBeLessThanOrEqual(0);
    for (const b of await page.getByRole("button", { name: /첫걸음|출석|숨은 업적|다시 시도/ }).all()) {
      const box = await b.boundingBox();
      if (box) expect(box.height, "누름 영역 높이").toBeGreaterThanOrEqual(44);
    }
    await ctx.close();
  });
});
