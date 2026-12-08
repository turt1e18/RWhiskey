import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

// Wiki correction requests (W7) on real screens: FE (next start) + BE + local copy DB. Run with --no-deps.
// WIKI_E2E_CRED names a local file with email=(operator) member=(member) password= lines; values are never printed.
const BE = process.env.E2E_API_URL ?? "http://localhost:8082";
const credFile = process.env.WIKI_E2E_CRED;
const cred: Record<string, string> = credFile
  ? Object.fromEntries(fs.readFileSync(credFile, "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
  : {};
const SLUG = process.env.WIKI_E2E_ARTICLE ?? "zz-w5-rich";
const RUN = Date.now().toString(36);
const LIMIT_HINT = "회원 요청 하루 5건 한도: 로컬 복사 DB에서 시험 회원의 오늘 wiki_correction_request.created_at을 하루 앞당긴 뒤 다시 실행";

const xsrfOf = async (ctx: BrowserContext | APIRequestContext) =>
  decodeURIComponent(("cookies" in ctx ? await ctx.cookies(BE) : (await ctx.storageState()).cookies).find((c) => c.name === "XSRF-TOKEN")?.value ?? "");

async function signIn(ctx: BrowserContext | APIRequestContext, email: string) {
  const req = "request" in ctx ? ctx.request : ctx;
  await req.get(`${BE}/api/auth/me`);
  const r = await req.post(`${BE}/api/auth/login`, { data: { email, pw: cred.password }, headers: { "X-XSRF-TOKEN": await xsrfOf(ctx) } });
  expect(r.status(), "login").toBe(200);
}

async function api(playwright: { request: { newContext: () => Promise<APIRequestContext> } }, email: string) {
  const c = await playwright.request.newContext();
  await signIn(c, email);
  const call = async (method: "get" | "post", path: string, data?: unknown, headers: Record<string, string> = {}) => {
    const r = await c[method](`${BE}${path}`, { data, headers: { "X-XSRF-TOKEN": await xsrfOf(c), ...headers } });
    return { status: r.status(), body: r.status() === 204 ? null : await r.json().catch(() => null) };
  };
  return { call, dispose: () => c.dispose() };
}

/** No open member request may sit on the article, or the form answers 409 (left over from an earlier run). */
async function clearOpen(member: Awaited<ReturnType<typeof api>>) {
  const mine = await member.call("get", "/api/wiki/correction-requests/mine");
  for (const r of mine.body.items) if (r.article.slug === SLUG && r.canWithdraw) await member.call("post", `/api/wiki/correction-requests/${r.id}/withdraw`, {});
}

async function axe(page: Page) {
  await page.waitForLoadState("networkidle");
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  for (const x of r.violations) test.info().annotations.push({ type: `${x.impact}:${x.id}`, description: `${x.nodes.length} — ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}` });
  return r.violations.filter((x) => x.impact === "critical" || x.impact === "serious").map((x) => `${x.id}(${x.nodes.length})`);
}

const form = (slug = SLUG) => `/contribute/wiki/${slug}`;
const problemBox = (page: Page) => page.getByLabel(/무엇이 잘못됐나요/);
const sendBtn = (page: Page) => page.getByRole("button", { name: "보내기" });

test.describe.configure({ mode: "serial" });

test.describe("WR 위키 수정 요청(회원)", () => {
  test.skip(!credFile, "WIKI_E2E_CRED 없음");
  let rid = 0;

  test.beforeAll(async ({ playwright }) => {
    const m = await api(playwright, cred.member);
    await clearOpen(m);
    await m.dispose();
  });

  test("R-1 비회원: 문서의 정보 수정 요청 → 로그인하고 계속 → 로그인 → 요청 화면에 바로 도착", async ({ page, isMobile }) => {
    test.skip(isMobile, "흐름은 데스크톱");
    await page.goto(`/wiki/${SLUG}`);
    await page.getByRole("button", { name: "이 문서의 정보 수정 요청" }).click();
    const d = page.getByRole("dialog", { name: "로그인하면 수정 요청을 보낼 수 있어요" });
    await expect(d.getByRole("button", { name: "로그인하고 계속" })).toBeFocused();
    await d.getByRole("button", { name: "로그인하고 계속" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.locator("#login-email").fill(cred.member);
    await page.locator("#login-password").fill(cred.password);
    await page.getByRole("button", { name: "바 방문" }).click();
    await expect(page).toHaveURL(new RegExp(`${form()}$`));
    await expect(page.getByRole("heading", { name: "정보 수정 요청" })).toBeVisible();
  });

  test("R-2 작성(필수 10자·자세히·링크 검사) → 보내기 → 접수 → 내 요청 탭 접수됨·글자 그대로", async ({ context, page, isMobile }) => {
    test.skip(isMobile, "흐름은 데스크톱");
    await signIn(context, cred.member);
    await page.goto(form());
    await expect(problemBox(page)).toBeVisible();
    expect(await (await page.request.get(form())).text()).toContain('name="robots" content="noindex, nofollow"');
    await problemBox(page).fill("아홉 글자 입니다");
    await expect(sendBtn(page)).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("‘무엇이 잘못됐나요?’를 10자 이상 쓰면 보낼 수 있어요.")).toBeVisible();
    await sendBtn(page).focus(); // aria-disabled keeps it focusable (Playwright will not click it): Enter goes to the field to fix
    await page.keyboard.press("Enter");
    await expect(problemBox(page)).toBeFocused();
    const problem = `<b>굵게</b> **별표** 숙성 기간 설명이 법령과 달라요 ${RUN}`;
    await problemBox(page).fill(problem);
    const section = page.getByLabel(/어느 부분인가요/);
    const second = await section.locator("option").nth(1);
    const anchor = (await second.getAttribute("value"))!;
    await section.selectOption(anchor);
    await page.getByText(/^자세히 쓰기/).click();
    await page.getByLabel(/근거 자료 링크/).fill("ftp://example.org/x");
    await expect(page.getByText("근거 링크는 http:// 또는 https://로 시작하는 주소만 쓸 수 있어요.")).toBeVisible();
    await sendBtn(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel(/근거 자료 링크/)).toBeFocused();
    await page.getByLabel(/근거 자료 링크/).fill("https://example.org/law");
    await page.getByLabel(/지금 적힌 내용/).fill("숙성 기간은 3년 이상이다.");
    await sendBtn(page).click();
    await expect(page.getByRole("heading", { name: "수정 요청을 보냈어요" })).toBeFocused();
    await expect(page.getByText("문서는 바로 바뀌지 않아요.")).toBeVisible();
    expect(await axe(page), "접수").toEqual([]);
    expect(await (await page.request.get(`/wiki/${SLUG}`)).text()).not.toContain(RUN);

    await page.getByRole("link", { name: /내 요청 확인/ }).click();
    await expect(page).toHaveURL(/\/contribute\/mine\?tab=wiki$/);
    await expect(page.getByRole("button", { name: "위키 수정 요청" })).toHaveAttribute("aria-pressed", "true");
    const item = page.getByRole("listitem").filter({ hasText: anchor.replace(/-/g, " ") }).first();
    await expect(item).toContainText("접수됨");
    await item.getByRole("button").first().click();
    await expect(item.getByText(problem, { exact: true })).toBeVisible();
    await expect(page.locator("main b")).toHaveCount(0);
    rid = (await (await page.request.get(`${BE}/api/wiki/correction-requests/mine`)).json()).items[0].id;
  });

  test("R-3 같은 문서 다시 → 처리 중 안내 · 이메일 → 해당 칸 안내(입력 유지)", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !rid, "R-2 필요");
    await signIn(context, cred.member);
    await page.goto(form());
    await problemBox(page).fill(`연락은 someone@example.org 로 주세요 ${RUN}`);
    await sendBtn(page).click();
    await expect(page.locator("#wr-problem-err")).toContainText("이메일이나 전화번호처럼 보이는 부분");
    await expect(problemBox(page)).toBeFocused();
    await expect(problemBox(page)).toHaveValue(new RegExp(RUN));
    await problemBox(page).fill(`두 번째 요청도 보내 봅니다 ${RUN}`);
    await sendBtn(page).click();
    const alert = page.getByRole("alert").filter({ hasText: "처리 중인 내 요청이 있어요" });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("link", { name: "내 요청 확인하기" })).toHaveAttribute("href", "/contribute/mine?tab=wiki");
    await expect(problemBox(page)).toHaveValue(`두 번째 요청도 보내 봅니다 ${RUN}`);
    await page.reload(); // kept in this browser: coming back after cancelling the old request loses nothing
    await expect(page.getByText("보관해 둔 내용을 채워 두었어요.")).toBeVisible();
    await expect(problemBox(page)).toHaveValue(`두 번째 요청도 보내 봅니다 ${RUN}`);
    await page.getByRole("button", { name: "지우고 새로 쓰기" }).click();
  });

  test("R-4 운영자 추가 정보 요청 → 답변 1회 → 검토 중 · 취소 → 취소됨", async ({ context, page, playwright, isMobile }) => {
    test.skip(isMobile || !rid, "R-2 필요");
    const op = await api(playwright, cred.email);
    const cur = await op.call("get", `/api/admin/wiki/requests/${rid}`);
    const ask = await op.call("post", `/api/admin/wiki/requests/${rid}/decision`, { version: cur.body.version, decision: "NEEDS_INFO", publicReply: "어느 법령 몇 조인지 알려 주세요." });
    expect(ask.status).toBe(200);
    await op.dispose();

    await signIn(context, cred.member);
    await page.goto("/contribute/mine?tab=wiki");
    const item = page.getByRole("listitem").first(); // newest first: the R-2 request
    await expect(item).toContainText("답변을 기다려요");
    await expect(item).toContainText("추가 정보 요청");
    await item.getByRole("button").first().click();
    await expect(item.getByText("운영자 질문")).toBeVisible();
    await expect(item).toContainText("어느 법령 몇 조인지 알려 주세요.");
    await item.getByLabel("답변 (한 번 보낼 수 있어요)").fill("주세법 시행령 별표입니다.");
    await item.getByRole("button", { name: "답변 보내기" }).click();
    await expect(item.getByRole("status")).toContainText("답변을 보냈어요.");
    await expect(item).toContainText("보낸 답변: 주세법 시행령 별표입니다.");
    await expect(item.getByText("운영자 질문")).toBeVisible(); // still the question until a decision replaces it
    await expect(item.getByLabel("답변 (한 번 보낼 수 있어요)")).toHaveCount(0);
    await expect(item).toContainText("검토 중");
    await item.getByRole("button", { name: "요청 취소하기" }).click();
    const confirm = item.getByRole("group", { name: "요청 취소 확인" });
    await expect(confirm.getByRole("button", { name: "그대로 두기" })).toBeFocused();
    await confirm.getByRole("button", { name: "취소하기" }).click();
    await expect(item).toContainText("취소됨");
    await expect(item.getByRole("button", { name: "요청 취소하기" })).toHaveCount(0);
  });

  test("R-5 운영자 수락 + 공개 때 연결 → 내 요청 반영됨 · 개정판 N과 답변", async ({ context, page, playwright, isMobile }) => {
    test.skip(isMobile || !rid, "R-2 필요");
    const m = await api(playwright, cred.member);
    const sub = await m.call("post", "/api/wiki/correction-requests", { slug: SLUG, problem: `반영 시험용 요청입니다 ${RUN}` });
    expect(sub.status, sub.status === 429 ? LIMIT_HINT : JSON.stringify(sub.body)).toBe(201);
    await m.dispose();
    const op = await api(playwright, cred.email);
    const req = await op.call("get", `/api/admin/wiki/requests/${sub.body.id}`);
    expect((await op.call("post", `/api/admin/wiki/requests/${sub.body.id}/decision`, { version: req.body.version, decision: "ACCEPTED", publicReply: "확인했어요. 문장을 고쳤어요." })).status).toBe(200);
    const art = await op.call("get", `/api/admin/wiki/articles/${req.body.article.id}`);
    const pub = await op.call("post", `/api/admin/wiki/articles/${art.body.id}/publish`, { version: art.body.version, reason: `요청 반영 시험 ${RUN}`, correctionRequestIds: [sub.body.id] }, { "Idempotency-Key": `w7-${RUN}` });
    expect(pub.status, JSON.stringify(pub.body)).toBe(200);
    await op.dispose();

    await signIn(context, cred.member);
    await page.goto("/contribute/mine?tab=wiki");
    const item = page.getByRole("listitem").filter({ hasText: new RegExp(`반영됨 · 개정판 ${pub.body.published.revNo}`) }).first();
    await expect(item).toBeVisible();
    await item.getByRole("button").first().click();
    await expect(item).toContainText("운영자 답변");
    await expect(item).toContainText("확인했어요. 문장을 고쳤어요.");
    await expect(item.getByRole("link", { name: `고친 문서 보기 (개정판 ${pub.body.published.revNo})` })).toBeVisible();
  });

  test("R-6 작성 중 로그인 끝남 → 입력 보관 → 다시 로그인 → 같은 화면에 복원", async ({ context, page, isMobile }) => {
    test.skip(isMobile, "흐름은 데스크톱");
    await signIn(context, cred.member);
    await page.goto(form());
    await expect(problemBox(page)).toBeVisible();
    await problemBox(page).fill(`세션이 끝난 뒤 보낸 요청 ${RUN}`);
    await context.clearCookies({ name: "JSESSIONID" });
    await sendBtn(page).click();
    const alert = page.getByRole("alert").filter({ hasText: "로그인이 끝나 보내지 못했어요" });
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "다시 로그인" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.locator("#login-email").fill(cred.member);
    await page.locator("#login-password").fill(cred.password);
    await page.getByRole("button", { name: "바 방문" }).click();
    await expect(page).toHaveURL(new RegExp(`${form()}$`));
    await expect(page.getByText("보관해 둔 내용을 채워 두었어요.")).toBeVisible();
    await expect(problemBox(page)).toHaveValue(`세션이 끝난 뒤 보낸 요청 ${RUN}`);
    await page.getByRole("button", { name: "지우고 새로 쓰기" }).click();
    await expect(problemBox(page)).toHaveValue("");
  });

  test("R-7·R-8·R-9 없는 문서 · 위스키 정보 탭 · 처리방침", async ({ context, page }) => {
    await page.goto(form("zz-none-w7"));
    await expect(page.getByRole("heading", { name: "수정 요청을 보낼 문서를 찾을 수 없어요" })).toBeVisible();
    await signIn(context, cred.member);
    await page.goto("/contribute/mine");
    await expect(page.getByRole("button", { name: "위스키 정보" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/아직 알려주신 정보가 없어요|항목 \d+개/).first()).toBeVisible();
    await page.goto("/privacy");
    await expect(page.getByText(/위키 수정 요청:/)).toBeVisible();
    await expect(page.getByText(/위스키 정보 제보와 위키 수정 요청은/)).toBeVisible();
  });

  test("A-1 axe: 요청 화면·내 요청 위키 탭(데스크톱·모바일)", async ({ context, page }) => {
    await signIn(context, cred.member);
    await page.goto(form());
    await expect(problemBox(page)).toBeVisible();
    await page.getByText(/^자세히 쓰기/).click();
    expect(await axe(page), "요청 화면").toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "가로 넘침 없음").toBe(true);
    await page.goto("/contribute/mine?tab=wiki");
    await expect(page.getByRole("button", { name: "위키 수정 요청" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("listitem").first().getByRole("button").first().click();
    expect(await axe(page), "내 요청").toEqual([]);
  });
});
