import fs from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// Operator shortcuts on public wiki screens, against a running FE + BE + DB. Run with --no-deps.
// WIKI_E2E_CRED names a local file with email=(operator) member=(member) password= lines; values are never printed.
const BE = process.env.E2E_API_URL ?? "http://localhost:8082";
const credFile = process.env.WIKI_E2E_CRED;
const cred: Record<string, string> = credFile
  ? Object.fromEntries(fs.readFileSync(credFile, "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
  : {};

async function signIn(ctx: BrowserContext, email: string) {
  await ctx.request.get(`${BE}/api/auth/me`);
  const xsrf = (await ctx.cookies(BE)).find((c) => c.name === "XSRF-TOKEN")?.value;
  const r = await ctx.request.post(`${BE}/api/auth/login`, { data: { email, pw: cred.password }, headers: xsrf ? { "X-XSRF-TOKEN": decodeURIComponent(xsrf) } : {} });
  expect(r.status(), "login").toBe(200);
}

const opLinks = (page: Page) => page.getByRole("link", { name: /이 문서 편집|새 문서 쓰기|문서 관리/ });
const correction = (page: Page) => page.getByRole("button", { name: /정보 수정 요청/ });

/** First published article from the wiki home (not a category). */
async function firstArticle(page: Page) {
  await page.goto("/wiki");
  const href = await page.locator('main a[href^="/wiki/"]:not([href^="/wiki/category"]):not([href^="/wiki/search"])').first().getAttribute("href");
  expect(href).toBeTruthy();
  return href!;
}

async function noOperatorUi(page: Page) {
  const article = await firstArticle(page);
  await page.waitForLoadState("networkidle"); // auth store settled
  await expect(opLinks(page)).toHaveCount(0);
  await page.goto(article);
  await expect(correction(page).first()).toBeVisible();
  await expect(opLinks(page)).toHaveCount(0);
}

test.describe("OP 위키 운영자 바로가기", () => {
  test.skip(!credFile, "WIKI_E2E_CRED 없음");

  test("OP-1 비로그인: 운영자 링크 없음, 수정 요청 보임", async ({ page }) => {
    await noOperatorUi(page);
  });

  test("OP-2 회원: 운영자 링크 없음, 수정 요청 보임", async ({ context, page }) => {
    await signIn(context, cred.member);
    await noOperatorUi(page);
  });

  test("OP-3 운영자: 문서 → 이 문서 편집 → 편집기, 수정 요청 숨김, 뒤로 가기 → 공개 문서", async ({ context, page }) => {
    await signIn(context, cred.email);
    const article = await firstArticle(page);
    const slug = decodeURIComponent(article.replace("/wiki/", ""));
    await page.goto(article);
    const edit = page.getByRole("link", { name: /이 문서 편집/ });
    await expect(edit).toBeInViewport({ ratio: 1 });
    await expect(correction(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await edit.click();
    await page.waitForURL(/\/admin\/wiki\/\d+$/);
    await expect(page.locator("#wk-slug")).toHaveValue(slug); // inside the closed 공개 설정 details
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${article}$`));
  });

  test("OP-4 운영자: 홈 → 새 문서 쓰기 / 문서 관리", async ({ context, page }) => {
    await signIn(context, cred.email);
    await page.goto("/wiki");
    await expect(page.getByRole("group", { name: "운영자 바로가기" })).toBeVisible();
    await page.getByRole("link", { name: /새 문서 쓰기/ }).click();
    await page.waitForURL(/\/admin\/wiki\/new$/);
    await page.goto("/wiki");
    await page.getByRole("link", { name: /문서 관리/ }).click();
    await page.waitForURL(/\/admin\/wiki$/);
    await expect(page.getByRole("heading", { name: "위키 문서" })).toBeVisible();
  });

  test("OP-5 운영자: 주소와 정확히 같지 않은 검색어는 목록에 머묾", async ({ context, page }) => {
    await signIn(context, cred.email);
    const slug = decodeURIComponent((await firstArticle(page)).replace("/wiki/", ""));
    const part = slug.slice(0, Math.max(2, slug.length - 2));
    await page.goto(`/admin/wiki?q=${encodeURIComponent(part)}`);
    await expect(page.getByRole("searchbox", { name: "제목·주소로 찾기" })).toHaveValue(part);
    await expect(page.getByRole("status").filter({ hasText: "정확히 같은 문서를 찾지 못했어요" })).toBeVisible();
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/admin\/wiki\?q=/);
  });
});
