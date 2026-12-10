import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

// W8 서비스 → 위키 용어 링크. 공개 slug 목록(GET /api/wiki/slugs)·위키 문서·로그인·칵테일 저장은 실제 FE(next start)→BE→복사 DB.
// AI 응답(위스키 v3 POST, 칵테일 /api/gemini)만 모의한다. 복사 DB 상태: maturation-cask·shake·nose-palate-finish 공개,
// cask-finishing 초안, flavor-words·stir 없음(scratchpad w8seed.cjs). --no-deps 로 실행, 흐름은 데스크톱만.
// WIKI_E2E_CRED: email=(운영자) member=(회원) password= 줄이 있는 로컬 파일. 값은 출력하지 않는다.
const BE = process.env.E2E_API_URL ?? "http://localhost:8082";
const credFile = process.env.WIKI_E2E_CRED;
const cred: Record<string, string> = credFile
  ? Object.fromEntries(fs.readFileSync(credFile, "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
  : {};
test.describe.configure({ mode: "serial" });
// W8_SHOTS=<폴더>: UX 검토용 화면 캡처(기기별). 비우면 캡처하지 않는다.
const SHOTS = process.env.W8_SHOTS;
const axeBad = async (page: Page, exclude?: string) => (await (exclude ? new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).exclude(exclude) : new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] })).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" , ")}`);
const shot = async (page: Page, name: string, info: { project: { name: string } }) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: false }); };
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop" && !SHOTS, "흐름은 데스크톱에서만(W8_SHOTS면 기기별 캡처)");
  test.skip(!credFile, "WIKI_E2E_CRED 없음");
});

async function signIn(ctx: BrowserContext) {
  await ctx.request.get(`${BE}/api/auth/me`);
  const xsrf = decodeURIComponent((await ctx.cookies(BE)).find((c) => c.name === "XSRF-TOKEN")?.value ?? "");
  const r = await ctx.request.post(`${BE}/api/auth/login`, { data: { email: cred.member, pw: cred.password }, headers: { "X-XSRF-TOKEN": xsrf } });
  expect(r.status(), "login").toBe(200);
}

const now = new Date().toISOString();
const later = new Date(Date.now() + 86_400_000).toISOString();
const src = [{ url: "https://example.com/product", observedAt: new Date(Date.now() - 3_600_000).toISOString() }];
const OPID = "11111111-2222-4333-8444-666666666666";
const SUGGESTION = {
  apiVersion: "V3", state: "SUCCESS", code: null, nextAction: "NONE", operationId: OPID, recommendationId: null, selected: null, evidenceUrl: null,
  appliedLevel: "INTERMEDIATE", recommendedAt: now,
  verification: { atRecommendation: "AI_SUGGESTED", current: "UNVERIFIED", certificateId: null },
  aiSuggestion: {
    id: OPID,
    identity: { brand: "W8 Distillery", expression: "Link 12 Year Old", category: "Single Malt", country: "Scotland", abv: 43, ageStatement: "NUMBERED", ageYears: 12 },
    presentation: { summary: ["[W8] 모의 바텐더 소개 문장이에요."], pairings: [] },
    notice: "[W8] AI가 제안한 정보예요.", reasons: [],
    catalogFacts: { status: "CURRENT", bottlingId: 1, factsDigest: "a".repeat(64), policyVersion: "S4_EVIDENCE_V1", checkedAt: now, validUntil: later,
      fields: [{ field: "maturationCask", value: "SHERRY", sources: src }, { field: "finishCask", value: "PORT", sources: src }] },
  },
};
const json = (route: Route, data: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
const COCKTAIL = {
  cocktailName: "[W8] 모의 다이키리 (Mock Daiquiri)", baseSpirit: "럼", abv: "약 20%", foodPairing: "[W8] 견과",
  bartenderMessage: "“[W8] 상큼하게 골랐어요.”", tastingNote: "맛 키워드: 상큼", checkList: ["럼 45ml", "라임 주스 20ml"],
  method: ["셰이커에 재료와 얼음을 넣고 10초 셰이크한다", "잔에 따르고 바 스푼으로 가볍게 스터한다", "마스터 레시피처럼 라임으로 장식한다"],
};

// The first visit to /main shows a notice dialog over the menu.
async function closeNotice(page: Page) {
  const close = page.getByRole("button", { name: "확인 및 닫기" });
  if (await close.waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false)) await close.click();
}

async function popupOf(page: Page, click: () => Promise<void>) {
  const [popup] = await Promise.all([page.context().waitForEvent("page"), click()]);
  await popup.waitForURL(/\/wiki\//);
  return popup;
}

test.describe("WL 서비스 → 위키 용어 링크", () => {
  test("WL-1 위스키 결과: 공개된 숙성 통만 ? 링크, 새 탭으로 열고 결과는 그대로", async ({ page, context }) => {
    await signIn(context);
    await page.route("**/api/recommendations/v3/ai-suggestions/*/feedback/EXPECTED", (r) => r.fulfill({ status: 204 }));
    await page.route("**/api/recommendations/v3/ai-suggestions", (r) => r.request().method() === "POST" ? json(r, SUGGESTION) : r.fallback());
    await page.goto("/mood/verified");
    const submit = page.getByRole("button", { name: /위스키 추천 받기|이전 주문 결과 확인|주문을 살펴보고/ });
    await expect(submit).toBeEnabled({ timeout: 20_000 });
    // 향 표현(flavor-words)은 공개 문서가 없으니 향 질문 옆 링크도 없다.
    await expect(page.getByRole("link", { name: /향 표현 뜻/ })).toHaveCount(0);
    await page.locator("label", { hasText: "중급" }).click();
    await page.getByRole("button", { name: "바닐라·캐러멜" }).click();
    await submit.click();
    await expect(page.getByText("Link 12 Year Old").first()).toBeVisible({ timeout: 20_000 });
    await page.getByText("병입 정보 더보기").click();
    const cask = page.getByRole("link", { name: "숙성 통 뜻 위키에서 보기 (새 창)" });
    await expect(cask).toBeVisible();
    await expect(cask).toHaveAttribute("target", "_blank");
    await cask.scrollIntoViewIfNeeded(); await shot(page, "wl1-whisky", test.info());
    expect(await axeBad(page), "axe 심각·중대").toEqual([]);
    await expect(page.getByRole("link", { name: /피니시 통 뜻/ })).toHaveCount(0);
    const popup = await popupOf(page, () => cask.click());
    expect(new URL(popup.url()).pathname).toBe("/wiki/maturation-cask");
    await expect(popup.getByRole("heading", { level: 1, name: "숙성 통" })).toBeVisible();
    await popup.close();
    await expect(page.getByText("Link 12 Year Old").first()).toBeVisible();
    await expect(page.getByText("Sherry (셰리)")).toBeVisible();
  });

  test("WL-2 노트 작성: 쓰는 법 링크가 새 탭으로 열리고 쓰던 내용은 남는다", async ({ page, context }) => {
    await signIn(context);
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill("[W8] 링크 시험");
    await page.getByText("향·맛·여운 나눠 적기").click();
    await page.getByLabel("향", { exact: true }).fill("[W8] 바닐라");
    const how = page.getByRole("link", { name: /향·맛·여운 쓰는 법 보기/ });
    await expect(how).toBeVisible();
    await how.scrollIntoViewIfNeeded(); await shot(page, "wl2-note", test.info());
    expect(await axeBad(page), "axe 심각·중대").toEqual([]);
    const popup = await popupOf(page, () => how.click());
    expect(new URL(popup.url()).pathname).toBe("/wiki/nose-palate-finish");
    await popup.close();
    await expect(page.getByLabel("위스키 이름")).toHaveValue("[W8] 링크 시험");
    await expect(page.getByLabel("향", { exact: true })).toHaveValue("[W8] 바닐라");
  });

  test("WL-3 칵테일 홈바 결과: 공개된 셰이크만 링크, 셰이커·마스터·미공개 스터는 글자 그대로", async ({ page, context }) => {
    await signIn(context);
    await page.route("**/api/google", (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
    await page.route("**/api/gemini", (r) => json(r, COCKTAIL));
    await page.goto("/cocktail");
    await page.getByRole("button", { name: "집에서 만들래요" }).click();
    const go = page.getByRole("button", { name: "칵테일 추천받기" });
    await expect(go).toBeEnabled();
    await go.click();
    await expect(page.getByRole("heading", { level: 1, name: /모의 다이키리/ })).toBeVisible({ timeout: 20_000 });
    const method = page.locator("h2", { hasText: "조주 방법" }).locator("..");
    await expect(method.getByRole("link")).toHaveCount(1);
    const shake = method.getByRole("link", { name: /셰이크/ });
    await expect(shake).toHaveAttribute("href", "/wiki/shake");
    await shake.scrollIntoViewIfNeeded(); await shot(page, "wl3-cocktail", test.info());
    // 기존 의견 버튼(CocktailFeedbackPanel)의 대비 부족은 W8 전부터 있던 문제라 따로 보고하고 여기서는 뺀다.
    expect(await axeBad(page, 'section[aria-label="이 추천에 대한 의견"]'), "axe 심각·중대").toEqual([]);
    await expect(method).toContainText("셰이커에 재료와 얼음을 넣고 10초 셰이크");
    await expect(method).toContainText("가볍게 스터한다");
    await expect(method).toContainText("마스터 레시피처럼");
  });

  test("WL-4 위키 메뉴: 플래그 꺼진 빌드의 메인에는 위키 링크가 없다", async ({ browser }) => {
    test.skip(process.env.E2E_WIKI_NAV === "1", "플래그 켠 빌드는 WL-5");
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto("/main");
    await expect(page.getByRole("link", { name: "위스키 정보 알려주기" }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('a[href="/wiki"]')).toHaveCount(0);
    await ctx.close();
  });

  test("WL-5 위키 메뉴: 플래그 켠 빌드는 데스크톱·모바일 메뉴 모두 /wiki", async ({ browser }, info) => {
    test.skip(process.env.E2E_WIKI_NAV !== "1", "E2E_WIKI_NAV=1 빌드에서만");
    test.skip(info.project.name !== "desktop", "데스크톱 한 번에 데스크톱·모바일 폭 메뉴를 함께 본다");
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto("/main");
    await closeNotice(page);
    const desk = page.getByRole("link", { name: "위키", exact: true });
    await expect(desk.first()).toBeVisible({ timeout: 20_000 });
    await desk.first().click();
    await expect(page).toHaveURL(/\/wiki$/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/main");
    await closeNotice(page);
    await page.getByRole("button", { name: /메뉴/ }).first().click();
    await expect(page.getByRole("link", { name: "위키", exact: true }).first()).toBeVisible();
    await ctx.close();
  });
});
