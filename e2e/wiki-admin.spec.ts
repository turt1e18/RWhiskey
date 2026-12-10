import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

// Wiki admin (W6) on real screens against a running FE + BE + DB. Run with --no-deps.
// WIKI_E2E_CRED names a local file with email=(operator) member=(member) password= lines; values are never printed.
const BE = process.env.E2E_API_URL ?? "http://localhost:8082";
const credFile = process.env.WIKI_E2E_CRED;
const cred: Record<string, string> = credFile
  ? Object.fromEntries(fs.readFileSync(credFile, "utf8").trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]))
  : {};
const RUN = Date.now().toString(36);
const slug = `zz-w6-${RUN}`;
const title = `관리 시험 ${RUN}`;

async function signIn(ctx: BrowserContext | APIRequestContext, email: string) {
  const req = "request" in ctx ? ctx.request : ctx;
  await req.get(`${BE}/api/auth/me`);
  const jar = "cookies" in ctx ? await ctx.cookies(BE) : (await req.storageState()).cookies;
  const xsrf = jar.find((c) => c.name === "XSRF-TOKEN")?.value;
  const r = await req.post(`${BE}/api/auth/login`, { data: { email, pw: cred.password }, headers: xsrf ? { "X-XSRF-TOKEN": decodeURIComponent(xsrf) } : {} });
  expect(r.status(), "login").toBe(200);
}

async function axe(page: Page) {
  await page.waitForLoadState("networkidle");
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  for (const x of r.violations) test.info().annotations.push({ type: `${x.impact}:${x.id}`, description: `${x.nodes.length} — ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}` });
  return r.violations.filter((x) => x.impact === "critical" || x.impact === "serious").map((x) => `${x.id}(${x.nodes.length})`);
}

const publicStatus = async (page: Page, path: string) => (await page.request.get(path, { maxRedirects: 0 })).status();
const band = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

async function publish(page: Page, reason: string | null, check?: number) {
  await page.getByRole("button", { name: "공개하기…" }).click();
  const d = page.getByRole("dialog", { name: "공개하기" });
  if (reason !== null) await d.getByLabel(/변경 사유/).fill(reason);
  if (check) await d.getByRole("checkbox", { name: new RegExp(`#${check}`) }).check();
  await d.getByRole("button", { name: /^개정판 \d+ 공개$/ }).click();
  await expect(d).toBeHidden();
}

/** A correction request from the member account (API). The BE allows 5 per member per day, counted in the DB. */
async function memberRequest(playwright: { request: { newContext: () => Promise<APIRequestContext> } }, articleSlug: string, problem: string) {
  const member = await playwright.request.newContext();
  await signIn(member, cred.member);
  const xsrf = (await member.storageState()).cookies.find((c) => c.name === "XSRF-TOKEN")?.value ?? "";
  const sub = await member.post(`${BE}/api/wiki/correction-requests`, { headers: { "X-XSRF-TOKEN": decodeURIComponent(xsrf) }, data: { slug: articleSlug, sectionAnchor: "정의", problem } });
  const body = await sub.text();
  await member.dispose();
  expect(sub.status(), sub.status() === 429
    ? "회원 요청 하루 5건 한도: 로컬 복사 DB에서 시험 회원의 오늘 wiki_correction_request.created_at을 하루 앞당긴 뒤 다시 실행"
    : body).toBe(201);
  return JSON.parse(body).id as number;
}

test.describe.configure({ mode: "serial" });

test.describe("WA 위키 관리자", () => {
  test.skip(!credFile, "WIKI_E2E_CRED 없음");
  let id = 0;

  test("F-10 회원 계정은 관리자 위키 화면을 볼 수 없다", async ({ context, page }) => {
    await signIn(context, cred.member);
    for (const path of ["/admin/wiki", "/admin/wiki-requests", "/admin/wiki/new"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없어요" })).toBeVisible();
      await expect(page.getByRole("link", { name: "위키 문서" })).toHaveCount(0);
    }
  });

  test("F-1·F-2 새 문서 초안 저장 → 점검 → 공개 → 공개 화면", async ({ context, page, isMobile }) => {
    test.skip(isMobile, "흐름은 데스크톱에서, 모바일은 R-1");
    await signIn(context, cred.email);
    await page.goto("/admin/wiki");
    await expect(page.getByRole("heading", { name: "위키 문서" })).toBeVisible();
    await page.getByRole("link", { name: "새 문서" }).click();
    await page.getByLabel(/제목\(한\)/).fill(title);
    await page.getByLabel("제목(영)").fill(`W6 Admin ${RUN}`);
    await page.getByRole("button", { name: "영문 제목에서 만들기" }).click();
    await expect(page.locator("#wk-slug")).toHaveValue(`w6-admin-${RUN}`);
    await page.locator("#wk-slug").fill(slug);
    await page.getByRole("combobox", { name: /분야/ }).selectOption("cask");
    await expect(page.getByText("● 저장 안 됨").filter({ visible: true })).toBeVisible();
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "새 문서를 초안으로 저장했어요.")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/wiki\/\d+$/);
    id = Number(page.url().split("/").pop());
    expect(await publicStatus(page, `/wiki/${slug}`), "초안은 공개 404").toBe(404);

    // F-2: missing summary/sources block publishing; Esc closes and returns focus to the opener (A-1).
    await page.getByRole("button", { name: "공개하기…" }).click();
    const d = page.getByRole("dialog", { name: "공개하기" });
    await expect(d.getByLabel(/변경 사유/)).toBeFocused();
    await expect(d.getByRole("list", { name: "공개 전 점검" })).toContainText("✗ 요약");
    await expect(d.getByRole("button", { name: "개정판 1 공개" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(d).toBeHidden();
    await expect(page.getByRole("button", { name: "공개하기…" })).toBeFocused();

    await page.getByLabel(/^요약/).fill("관리자 화면 시험 문서의 첫 요약");
    await page.locator("#wk-md").fill("## 정의\n첫 공개 본문 문장.\n\n## 더 보기\n[싱글 몰트](/wiki/single-malt)");
    await page.getByRole("button", { name: /출처 추가/ }).click();
    await page.getByLabel("제목", { exact: true }).fill("Scotch Whisky Regulations 2009");
    await expect(page.getByRole("region", { name: "미리보기" }).getByRole("heading", { name: "정의" })).toBeVisible();
    await publish(page, null); // first publish: the reason starts as "첫 공개"
    await expect(band(page, "‘개정판 1’ 공개 완료. 공개 화면 갱신됨.")).toBeVisible();
    const pub = await page.request.get(`/wiki/${slug}`);
    expect(pub.status()).toBe(200);
    expect(await pub.text()).toContain("첫 공개 본문 문장.");
  });

  test("F-3 초안 수정은 공개 화면을 바꾸지 않음 · 다른 곳에서 먼저 저장하면 409 안내·입력 보존", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await page.getByLabel(/^요약/).fill("공개 전 바꾼 요약");
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "초안을 저장했어요. 공개 화면은 공개하기 전까지 그대로예요.")).toBeVisible();
    expect(await (await page.request.get(`/wiki/${slug}`)).text()).not.toContain("공개 전 바꾼 요약");
    await page.goto("/admin/wiki");
    await page.getByRole("button", { name: "공개+변경" }).click();
    await page.locator("#wk-admin-q").fill(RUN);
    await page.getByRole("button", { name: "찾기" }).click();
    await expect(page.getByRole("row", { name: new RegExp(title) })).toContainText("공개 · 변경 있음");

    // Someone else saves first (same operator, API) → this screen's save is a conflict, typed input stays.
    await page.goto(`/admin/wiki/${id}`);
    await page.locator("#wk-md").fill("## 정의\n내가 쓰던 본문.");
    const cur = await (await page.request.get(`${BE}/api/admin/wiki/articles/${id}`)).json();
    const xsrf = (await context.cookies(BE)).find((c) => c.name === "XSRF-TOKEN")?.value ?? "";
    const other = await page.request.put(`${BE}/api/admin/wiki/articles/${id}`, {
      headers: { "X-XSRF-TOKEN": decodeURIComponent(xsrf) },
      data: { version: cur.version, type: cur.type, categoryCode: cur.categoryCode, titleKo: cur.titleKo, titleEn: cur.titleEn, summary: "다른 곳의 요약", bodyMd: cur.bodyMd, sources: cur.sources, related: cur.related },
    });
    expect(other.status()).toBe(200);
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "다른 곳에서 이 문서가 먼저 저장됐어요" })).toBeVisible();
    await expect(page.locator("#wk-md")).toHaveValue("## 정의\n내가 쓰던 본문.");
    page.once("dialog", (dlg) => dlg.accept());
    await page.getByRole("button", { name: "최신 내용 불러오기" }).click();
    await expect(page.getByLabel(/^요약/)).toHaveValue("다른 곳의 요약");
  });

  test("F-4·F-6 주소 변경 → 옛 주소 308 · 개정판 보기 → 초안으로 불러오기", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await page.getByText(/^공개 설정/).click();
    await page.locator("#wk-slug").fill(`${slug}-b`);
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, /주소를 바꿨어요.*공개 화면 갱신됨/)).toBeVisible();
    const old = await page.request.get(`/wiki/${slug}`, { maxRedirects: 0 });
    expect(old.status()).toBe(308);
    expect(old.headers().location).toContain(`/wiki/${slug}-b`);
    await publish(page, "요약 바꿈");
    await expect(band(page, "‘개정판 2’ 공개 완료.")).toBeVisible();
    await page.getByRole("button", { name: "공개하기…" }).click(); // nothing changed since revision 2 → nothing to publish
    const same = page.getByRole("dialog", { name: "공개하기" });
    await expect(same).toContainText("공개 중인 개정판 2과 내용이 같아요.");
    await expect(same.getByRole("button", { name: "개정판 3 공개" })).toBeDisabled();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "개정판 1 보기" }).click();
    const d = page.getByRole("dialog", { name: "개정판 1" });
    await expect(d.getByRole("button", { name: "닫기" })).toBeFocused();
    await expect(d).toContainText("관리자 화면 시험 문서의 첫 요약");
    await d.getByRole("button", { name: "초안으로 불러오기" }).click();
    await expect(band(page, "개정판 1의 내용을 초안으로 불러왔어요.")).toBeVisible();
    await expect(page.getByLabel(/^요약/)).toHaveValue("관리자 화면 시험 문서의 첫 요약");
    expect(await (await page.request.get(`/wiki/${slug}-b`)).text()).toContain("다른 곳의 요약");
  });

  test("F-7 회원 요청 → 검토(글자 그대로) → 수락 → 공개 때 체크 → 반영됨", async ({ context, page, playwright, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    const problem = `<b>굵게</b> **별표** [링크](https://example.org) 시험 ${RUN}`;
    const rid = await memberRequest(playwright, `${slug}-b`, problem);

    await signIn(context, cred.email);
    await page.goto("/admin/wiki-requests");
    await expect(page.getByRole("button", { name: "새 요청" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("link", { name: new RegExp(`#${rid}`) }).click();
    await expect(page.getByRole("heading", { name: new RegExp(`수정 요청 #${rid}`) })).toBeVisible();
    await expect(page.getByText(problem, { exact: true })).toBeVisible();
    await expect(page.locator("main b")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^결정 저장/ })).toBeDisabled();
    await page.getByText("수락", { exact: true }).click();
    await page.getByLabel(/사용자에게 보일 답변/).fill("확인했어요. 문서에 반영할게요.");
    await page.getByRole("button", { name: /^결정 저장/ }).click();
    await expect(band(page, "결정을 저장했어요.")).toBeVisible();
    await page.getByRole("link", { name: /문서 편집 열기/ }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/wiki/${id}$`));
    await page.locator("#wk-md").fill("## 정의\n요청을 반영한 본문 문장.");
    await publish(page, "요청 반영", rid);
    await expect(band(page, `요청 #${rid}은 요청자에게 ‘반영됨’으로 보여요.`)).toBeVisible();
    await page.goto(`/admin/wiki-requests/${rid}`);
    await expect(page.getByRole("heading", { name: /결정: 반영됨 · 개정판 3/ })).toBeVisible();
  });

  test("F-9 공개 화면 갱신 실패 띠 → 다시 시도", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    await signIn(context, cred.email);
    await page.route("**/api/wiki/revalidate", (r) => r.fulfill({ status: 500, body: "{}" }));
    await page.goto(`/admin/wiki/${id}`);
    await page.getByLabel(/^요약/).fill("갱신 실패 시험 요약");
    await publish(page, "갱신 실패 시험");
    await expect(band(page, "공개 화면 갱신 실패 — 최대 1시간 뒤 자동 반영돼요.")).toBeVisible();
    await page.unroute("**/api/wiki/revalidate");
    await page.getByRole("button", { name: "다시 시도" }).click();
    await expect(band(page, /^공개 화면 갱신됨\.$/)).toBeVisible();
  });

  test("F-8 로그인이 끝난 뒤 저장 → 입력 보관 → 다시 로그인 → 불러오기", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await expect(page.getByLabel(/^요약/)).toBeVisible(); // signed-in screen first, then the session ends
    await context.clearCookies({ name: "JSESSIONID" }); // an expired session keeps the XSRF cookie, so the BE answers 401 (not 403)
    await page.getByLabel(/^요약/).fill("세션 만료 때 쓴 요약");
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "로그인이 끝나 저장하지 못했어요" })).toBeVisible();
    let asked = false;
    page.on("dialog", (dlg) => { asked = true; void dlg.dismiss(); });
    await page.getByRole("link", { name: "다시 로그인" }).click(); // input is already stashed → no leave warning
    await expect(page).toHaveURL(/\/login/);
    expect(asked).toBe(false);
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await expect(band(page, "저장하지 못한 입력이 있어요")).toBeVisible();
    await page.getByRole("button", { name: "불러오기", exact: true }).click();
    await expect(page.getByLabel(/^요약/)).toHaveValue("세션 만료 때 쓴 요약");
    await expect(page.getByText("● 저장 안 됨").filter({ visible: true })).toBeVisible();
  });

  test("F-11·F-12 보안 확인 쿠키만 만료 → 다시 눌러 저장 · 쿠키 전부 없음 → 로그인 안내(권한 없음 아님)", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await expect(page.getByLabel(/^요약/)).toBeVisible();
    await context.clearCookies({ name: "XSRF-TOKEN" });
    await page.getByLabel(/^요약/).fill("보안 확인 만료 때 쓴 요약");
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "보안 확인 정보가 만료돼 새로 받았어요" })).toBeVisible();
    await expect(page.getByLabel(/^요약/)).toHaveValue("보안 확인 만료 때 쓴 요약");
    await page.getByRole("button", { name: "초안 저장" }).click(); // /api/auth/me handed out a new cookie
    await expect(band(page, "초안을 저장했어요.")).toBeVisible();

    await context.clearCookies(); // session and XSRF both gone: the BE answers 403 (CSRF) first
    await page.getByLabel(/^요약/).fill("쿠키를 모두 지운 뒤 쓴 요약");
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "로그인이 끝나 저장하지 못했어요" })).toBeVisible();
    await expect(page.getByText("운영자 권한이 없어요")).toHaveCount(0);
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await page.getByRole("button", { name: "버리기" }).click();
  });

  test("F-13 요청 검토 중 로그인 끝남 → 결정·답변 보관 → 다시 로그인 → 채워짐 → 저장", async ({ context, page, playwright, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    const rid = await memberRequest(playwright, `${slug}-b`, `세션 만료 시험 요청 ${RUN}`);
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki-requests/${rid}`);
    await page.getByText("반려", { exact: true }).click();
    await page.getByLabel(/사용자에게 보일 답변/).fill("이미 문서에 있는 내용이에요.");
    await context.clearCookies({ name: "JSESSIONID" });
    await page.getByRole("button", { name: /^결정 저장/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "로그인이 끝나 저장하지 못했어요. 쓴 결정과 답변은" })).toBeVisible();
    await expect(page.getByRole("link", { name: "다시 로그인" })).toBeVisible();
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki-requests/${rid}`);
    await expect(band(page, "쓰던 결정과 답변을 채워 두었어요")).toBeVisible();
    await expect(page.getByRole("radio", { name: "반려" })).toBeChecked();
    await expect(page.getByLabel(/사용자에게 보일 답변/)).toHaveValue("이미 문서에 있는 내용이에요.");
    await page.getByRole("button", { name: /^결정 저장/ }).click();
    await expect(band(page, "결정을 저장했어요.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "결정: 반려" })).toBeVisible();
    await expect(page.getByText("쓰던 결정과 답변을 채워 두었어요")).toHaveCount(0);
  });

  test("F-5 보관(사유 필수) → 공개 404 → 보관 해제 · 공개 이력 없는 초안 삭제", async ({ context, page, isMobile }) => {
    test.skip(isMobile || !id, "F-1 필요");
    await signIn(context, cred.email);
    await page.goto(`/admin/wiki/${id}`);
    await expect(page.getByRole("group", { name: "저장과 공개" }).getByRole("button", { name: "보관…" })).toHaveCount(0); // kept apart (UX review 5)
    await page.getByRole("region", { name: "문서 관리" }).getByRole("button", { name: "보관…" }).click();
    const d = page.getByRole("dialog", { name: "이 문서를 보관할까요?" });
    await expect(d.getByLabel(/보관 사유/)).toBeFocused();
    await expect(d.getByRole("button", { name: "보관하고 공개 중단" })).toBeDisabled();
    await d.getByLabel(/보관 사유/).fill("시험 종료");
    await d.getByRole("button", { name: "보관하고 공개 중단" }).click();
    await expect(band(page, /문서를 보관했어요.*공개 화면 갱신됨/)).toBeVisible();
    expect(await publicStatus(page, `/wiki/${slug}-b`)).toBe(404);
    await page.getByRole("button", { name: "보관 해제" }).click();
    await expect(band(page, "보관을 풀었어요.")).toBeVisible();
    await expect(page.getByText(/^초안/).first()).toBeVisible();

    await page.goto("/admin/wiki/new");
    await page.getByLabel(/제목\(한\)/).fill(`지울 초안 ${RUN}`);
    await page.locator("#wk-slug").fill(`zz-w6-del-${RUN}`);
    await page.getByRole("combobox", { name: /분야/ }).selectOption("cask");
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "새 문서를 초안으로 저장했어요.")).toBeVisible();
    await page.getByRole("button", { name: "삭제…" }).click();
    const del = page.getByRole("dialog", { name: "이 초안을 지울까요?" });
    await expect(del.getByRole("button", { name: "취소" })).toBeFocused();
    await del.getByRole("button", { name: "지우기" }).click();
    await expect(page).toHaveURL(/\/admin\/wiki$/);
    await page.locator("#wk-admin-q").fill(`zz-w6-del-${RUN}`);
    await page.getByRole("button", { name: "찾기" }).click();
    await expect(page.getByText(`‘zz-w6-del-${RUN}’에 맞는 문서가 없어요.`)).toBeVisible();

    // Leave the test document archived so later runs do not see it as public.
    await page.goto(`/admin/wiki/${id}`);
    await publish(page, "보관 전 재공개");
    await page.getByRole("button", { name: "보관…" }).click();
    await page.getByRole("dialog", { name: "이 문서를 보관할까요?" }).getByLabel(/보관 사유/).fill("시험 정리");
    await page.getByRole("dialog", { name: "이 문서를 보관할까요?" }).getByRole("button", { name: "보관하고 공개 중단" }).click();
    await expect(band(page, "문서를 보관했어요.")).toBeVisible();
  });

  test("F-14·F-15·F-16 고치러 가기 · 모바일 하단 저장·공개 막대 · 출처 빈칸 경고", async ({ context, page, isMobile }) => {
    await signIn(context, cred.email);
    await page.goto("/admin/wiki/new");
    await expect(page.getByRole("heading", { name: "새 문서" })).toBeVisible();
    const bar = page.getByRole("group", { name: "저장과 공개" });
    if (isMobile) {
      // F-15: the bar sits on the bottom edge of the screen while the page scrolls.
      await page.locator("#wk-md").scrollIntoViewIfNeeded();
      const box = await bar.boundingBox();
      const vh = page.viewportSize()!.height;
      expect(box && Math.abs(box.y + box.height - vh) <= 1, "막대가 화면 아래 끝").toBe(true);
      await expect(bar).toContainText("아직 저장 안 함");
    } else {
      expect(await bar.evaluate((e) => getComputedStyle(e).position), "데스크톱은 제자리").toBe("static");
    }
    await page.getByLabel(/제목\(한\)/).fill(`고치러 가기 ${RUN}`);
    if (isMobile) {
      await expect(bar).toContainText("● 저장 안 됨");
      await page.getByRole("button", { name: "미리보기", exact: true }).click(); // "고치러 가기" must bring the input tab back
    }
    await bar.getByRole("button", { name: "공개하기…" }).click();
    let d = page.getByRole("dialog", { name: "공개하기" });
    await d.getByRole("button", { name: "요약 고치러 가기" }).click();
    await expect(d).toBeHidden();
    await expect(page.locator("#wk-summary")).toBeFocused();
    await bar.getByRole("button", { name: "공개하기…" }).click();
    d = page.getByRole("dialog", { name: "공개하기" });
    await d.getByRole("button", { name: "분야 고치러 가기" }).click(); // inside the folded 공개 설정 (open on a new doc, closed here)
    await expect(page.locator("#wk-cat")).toBeFocused();

    if (isMobile) {
      // Saving from the bottom bar: the message at the top scrolls into view (UX review 1).
      await page.locator("#wk-md").scrollIntoViewIfNeeded();
      await bar.getByRole("button", { name: "초안 저장" }).click(); // no slug yet → the BE refuses
      await expect(page.locator("#wk-msg [role=alert]")).toBeInViewport();
      return;
    }
    // F-16: a source with only a title warns, but publishing stays possible.
    await page.locator("#wk-slug").fill(`zz-w6-fix-${RUN}`);
    await page.locator("#wk-cat").selectOption("cask");
    await page.locator("#wk-summary").fill("요약");
    await page.locator("#wk-md").fill("## 정의\n본문");
    await page.getByRole("button", { name: /출처 추가/ }).click();
    await page.getByLabel("제목", { exact: true }).fill("주소 없는 출처");
    await page.locator("#wk-sources").getByLabel("확인일", { exact: true }).fill("");
    await expect(page.getByText(/주소·확인일·종류가 비어 있어요/)).toBeVisible();
    await bar.getByRole("button", { name: "공개하기…" }).click();
    d = page.getByRole("dialog", { name: "공개하기" });
    await expect(d).toContainText("⚠ 출처 1에 주소·확인일·종류가 없어요");
    await expect(d.getByRole("button", { name: "개정판 1 공개" })).toBeEnabled();
    await d.getByRole("button", { name: "출처 1 채우러 가기" }).click();
    await expect(page.locator("#wk-src-0-url")).toBeFocused();

    // CSRF cookie gone while the dialog is open: the message stays in the dialog with the reason kept (UX review 2). Nothing is created.
    await bar.getByRole("button", { name: "공개하기…" }).click();
    d = page.getByRole("dialog", { name: "공개하기" });
    await d.getByLabel(/변경 사유/).fill("대화 상자 유지 시험");
    await context.clearCookies({ name: "XSRF-TOKEN" });
    await d.getByRole("button", { name: "개정판 1 공개" }).click();
    await expect(d.getByRole("alert")).toContainText("같은 버튼을 다시 눌러 주세요");
    await expect(d.getByLabel(/변경 사유/)).toHaveValue("대화 상자 유지 시험");
    await d.getByRole("button", { name: "취소" }).click();
  });

  test("MI-1·MI-2 마크다운 파일 불러오기 → 입력칸·미리보기 → 초안 저장 / 기존 문서는 확인 뒤 덮어씀, 주소 유지", async ({ context, page, isMobile }, info) => {
    await signIn(context, cred.email);
    const mi = `zz-mi-${RUN}-${info.project.name}`;
    const md = (s: string, t: string, extra = "") => ({ name: `${s}.md`, mimeType: "text/markdown", buffer: Buffer.from(`---
slug: ${s}
type: TERM
category: cask
titleKo: ${t}
aliases: [별칭 ${s}]
summary: 파일에서 불러온 요약
related: [zz-not-here]
sources:
  - title: Scotch Whisky Regulations 2009
    publisher: UK Government
    kind: LAW
    url: https://www.legislation.gov.uk/uksi/2009/2890
    checkedAt: 2026-12-08
${extra}---

## 정의

파일에서 불러온 본문.
`) });
    await page.goto("/admin/wiki/new");
    await expect(page.getByRole("heading", { name: "새 문서" })).toBeVisible();
    const pick = page.getByLabel("마크다운 파일 불러오기");
    await pick.setInputFiles(md(mi, `불러오기 시험 ${RUN} ${info.project.name}`));
    const note = page.getByRole("status").filter({ hasText: "아직 저장 안 함" });
    await expect(note).toContainText("출처 1건");
    await expect(note).toContainText("관련 문서 'zz-not-here': 없는 문서라 빼 두었어요.");
    await expect(page.locator("#wk-title")).toHaveValue(`불러오기 시험 ${RUN} ${info.project.name}`);
    await expect(page.locator("#wk-slug")).toHaveValue(mi);
    await expect(page.locator("#wk-md")).toHaveValue("## 정의\n\n파일에서 불러온 본문.");
    if (isMobile) await page.getByRole("button", { name: "미리보기", exact: true }).click();
    await expect(page.getByRole("region", { name: "미리보기" }).getByRole("heading", { name: `불러오기 시험 ${RUN} ${info.project.name}` })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "가로 넘침 없음").toBe(true);
    expect(await publicStatus(page, `/wiki/${mi}`), "불러오기만으로는 저장 안 됨").toBe(404);
    const found = await page.request.get(`${BE}/api/admin/wiki/articles?q=${mi}`).then((r) => r.json());
    expect((found.data ?? found).items, "아직 서버에 없음").toEqual([]);
    expect(await axe(page), "불러오기 안내").toEqual([]);
    await page.getByRole("button", { name: "초안 저장" }).click();
    await expect(band(page, "새 문서를 초안으로 저장했어요.")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/wiki\/\d+$/);
    expect(await publicStatus(page, `/wiki/${mi}`), "초안은 공개 404").toBe(404);
    await expect(note, "저장 뒤에는 ‘아직 저장 안 함’ 안내가 사라짐").toHaveCount(0);

    // MI-2: an existing article asks before overwriting; cancel keeps the input, accept fills it and keeps the slug.
    if (isMobile) await page.getByRole("button", { name: "입력", exact: true }).click();
    page.once("dialog", (d) => d.dismiss());
    await pick.setInputFiles(md("other-slug", `바뀐 제목 ${info.project.name}`));
    await expect(page.locator("#wk-title")).toHaveValue(`불러오기 시험 ${RUN} ${info.project.name}`);
    page.once("dialog", (d) => d.accept());
    await pick.setInputFiles(md("other-slug", `바뀐 제목 ${info.project.name}`, "author: me\n"));
    await expect(page.locator("#wk-title")).toHaveValue(`바뀐 제목 ${info.project.name}`);
    await expect(page.locator("#wk-slug")).toHaveValue(mi);
    await expect(note).toContainText("주소(슬러그)는 바꾸지 않았어요");
    await expect(note).toContainText("읽지 않은 항목: author");
    await expect(page.getByText("● 저장 안 됨").filter({ visible: true })).toBeVisible();
    await note.getByRole("button", { name: "불러오기 전으로 되돌리기" }).click();
    await expect(page.locator("#wk-title")).toHaveValue(`불러오기 시험 ${RUN} ${info.project.name}`);
    await expect(note).toHaveCount(0);
  });

  test("MI-3·MI-4 붙여넣어 불러오기 → 경고의 고치러 가기 → 그 칸 · 파일 끌어다 놓기(데스크톱)", async ({ context, page, isMobile }, info) => {
    await signIn(context, cred.email);
    const t = `붙여넣기 시험 ${RUN} ${info.project.name}`;
    await page.goto("/admin/wiki/new");
    await expect(page.getByRole("heading", { name: "새 문서" })).toBeVisible();
    const open = page.getByRole("button", { name: "텍스트 붙여넣어 불러오기" });
    await open.click();
    await expect(open).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#wk-paste")).toBeFocused();
    const fill = page.getByRole("button", { name: "입력칸 채우기" });
    await expect(fill).toBeDisabled();
    await page.locator("#wk-paste").fill(`---\ntitleKo: ${t}\ncategory: nowhere\nsources:\n  - just text\n  - title: 출처 B\n    url: https://b.example/\n---\n\n## 정의\n\n붙여넣은 본문.`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "붙여넣기 상자 가로 넘침 없음").toBe(true);
    expect(await axe(page), "붙여넣기 상자").toEqual([]);
    await fill.click();
    const note = page.getByRole("status").filter({ hasText: "붙여넣은 텍스트를 불러왔어요" });
    await expect(note).toContainText("아직 저장 안 함");
    await expect(page.locator("#wk-paste"), "채운 뒤 상자는 닫힘").toHaveCount(0);
    await expect(page.locator("#wk-title")).toHaveValue(t);
    await expect(note).toContainText("파일의 출처 1번째 항목");
    expect(await axe(page), "고치러 가기가 있는 안내").toEqual([]);

    // The category lives in the folded "공개 설정"; on mobile the preview tab hides the inputs.
    if (isMobile) await page.getByRole("button", { name: "미리보기", exact: true }).click();
    const warnings = note.getByRole("listitem");
    await warnings.filter({ hasText: "분야 'nowhere'" }).getByRole("button", { name: /고치러 가기/ }).click();
    await expect(page.locator("#wk-cat")).toBeFocused();
    await expect(page.locator("#wk-cat")).toBeInViewport();
    await expect(warnings.filter({ hasText: "분야 'nowhere'" }), "누른 경고는 확인함 표시").toContainText("✓ 확인함");
    await expect(warnings.filter({ hasText: "분야 'nowhere'" }).getByRole("button", { name: /다시 가기/ })).toBeVisible();
    await warnings.filter({ hasText: "출처 1: 종류가 없어요" }).getByRole("button", { name: /고치러 가기/ }).click();
    await expect(page.locator("#wk-src-0-kind")).toBeFocused();
    await expect(warnings.filter({ hasText: "읽지 않은" }).getByRole("button"), "고칠 칸이 없는 경고에는 버튼 없음").toHaveCount(0);
    const found = await page.request.get(`${BE}/api/admin/wiki/articles?q=${encodeURIComponent(t)}`).then((r) => r.json());
    expect((found.data ?? found).items, "저장 안 됨").toEqual([]);

    if (isMobile) return;
    // MI-4: a synthetic file drop goes through the same window listeners a real drag uses.
    const fire = (type: "dragover" | "drop") => page.evaluate((type) => {
      const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: (window as unknown as { __dt: DataTransfer }).__dt });
      document.getElementById("wk-md")!.dispatchEvent(ev);
      return ev.defaultPrevented;
    }, type);
    const drop = async (names: string[], body: string) => {
      await page.evaluate(({ names, body }) => {
        const dt = new DataTransfer();
        for (const n of names) dt.items.add(new File([body], n, { type: "text/markdown" }));
        (window as unknown as { __dt: DataTransfer }).__dt = dt;
      }, { names, body });
      expect(await fire("dragover"), "dragover: 브라우저 기본 동작 막음").toBe(true);
      await expect(page.getByText("놓으면 입력칸을 채워요")).toBeVisible();
      expect(await fire("drop"), "drop: 브라우저가 파일을 열지 않음").toBe(true);
    };
    const url = page.url();
    await drop(["a.md", "b.md"], "x");
    await expect(page.getByRole("status").filter({ hasText: "‘a.md, b.md’ 파일을 불러오지 못했어요. 파일은 한 번에 하나만" })).toBeVisible();
    page.once("dialog", (d) => d.accept());
    await drop(["drop.md"], `---
titleKo: 끌어다 놓기 ${t}
---
본문`);
    await expect(page.locator("#wk-title")).toHaveValue(`끌어다 놓기 ${t}`);
    await expect(page.getByRole("status").filter({ hasText: "‘drop.md’ 파일을 불러왔어요" })).toBeVisible();
    await expect(page.getByText("놓으면 입력칸을 채워요")).toHaveCount(0);
    expect(page.url(), "화면을 떠나지 않음").toBe(url);
  });

  test("MI-5 마크다운으로 내려받기 → 다른 새 문서에서 다시 불러오기 · 형식/AI 안내문 복사", async ({ context, page }, info) => {
    await signIn(context, cred.email);
    const s = `zz-mi5-${RUN}-${info.project.name}`;
    const t = `내려받기 시험 ${RUN} ${info.project.name}`;
    await page.goto("/admin/wiki/new");
    await expect(page.getByRole("heading", { name: "새 문서" })).toBeVisible();
    await page.getByRole("button", { name: "텍스트 붙여넣어 불러오기" }).click();
    await page.locator("#wk-paste").fill(`---\nslug: ${s}\ntitleKo: "${t} # 샵"\naliases:\n  - "쉼표, 별칭 ${s}"\n---\n\n## 정의\n\n**셰리(Sherry)**는 본문.`);
    await page.getByRole("button", { name: "입력칸 채우기" }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "마크다운으로 내려받기" }).click()]);
    expect(file.suggestedFilename()).toBe(`${s}.md`);
    await expect(page.getByRole("status").filter({ hasText: `‘${s}.md’로 내려받았어요. 서버에는 저장되지 않았고` })).toBeVisible();
    const text = fs.readFileSync((await file.path())!, "utf8");
    expect(text).toContain(`titleKo: "${t} # 샵"`);
    expect(await publicStatus(page, `/wiki/${s}`), "내려받기는 서버에 저장하지 않음").toBe(404);

    const p2 = await context.newPage();
    await p2.goto("/admin/wiki/new");
    await p2.getByLabel("마크다운 파일 불러오기").setInputFiles({ name: `${s}.md`, mimeType: "text/markdown", buffer: Buffer.from(text) });
    await expect(p2.locator("#wk-title")).toHaveValue(`${t} # 샵`);
    await expect(p2.locator("#wk-slug")).toHaveValue(s);
    await expect(p2.locator("#wk-md")).toHaveValue("## 정의\n\n**셰리(Sherry)**는 본문.");
    await expect(p2.getByRole("button", { name: `별칭 쉼표, 별칭 ${s} 삭제` }), "쉼표가 든 별칭도 하나로").toBeVisible();
    await expect(p2.getByRole("status").filter({ hasText: "불러왔어요" })).not.toContainText("확인할 것");
    await p2.close();

    if (info.project.name === "tablet") return; // WebKit: no clipboard permission to grant in Playwright
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByText("파일 형식 보기").click();
    await page.getByRole("button", { name: "형식 복사" }).click();
    await expect(page.getByRole("status").filter({ hasText: "형식을 복사했어요." })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("titleKo: 셰리 캐스크");
    await page.getByRole("button", { name: "AI에게 줄 안내문 복사" }).click();
    await expect(page.getByRole("status").filter({ hasText: "AI에게 줄 안내문을 복사했어요. 붙여넣은 뒤 ‘주제’ 줄을 채워 주세요." })).toBeVisible();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain("지어내지");
    expect(prompt).toMatch(/cask\(/);
    expect(await axe(page), "형식 보기 열림").toEqual([]);
  });

  test("R-1·A-1 반응형(입력/미리보기 탭 · 두 칸)과 axe", async ({ context, page, isMobile }) => {
    await signIn(context, cred.email);
    if (!isMobile) await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/admin/wiki");
    await expect(page.getByRole("heading", { name: "위키 문서" })).toBeVisible();
    expect(await axe(page), "목록").toEqual([]);
    await page.goto("/admin/wiki/new");
    await expect(page.getByRole("heading", { name: "새 문서" })).toBeVisible();
    const tabs = page.getByRole("group", { name: "편집 보기" });
    const preview = page.getByRole("region", { name: "미리보기" });
    if (isMobile) {
      await expect(tabs).toBeVisible();
      await expect(preview).toBeHidden();
      await page.getByRole("button", { name: "미리보기", exact: true }).click();
      await expect(preview).toBeVisible();
      await expect(page.locator("#wk-md")).toBeHidden();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "가로 넘침 없음").toBe(true);
    } else {
      await expect(tabs).toBeHidden();
      await expect(preview).toBeVisible();
      await expect(page.locator("#wk-md")).toBeVisible();
    }
    expect(await axe(page), "편집").toEqual([]);
    await page.goto("/admin/wiki-requests");
    await page.getByRole("button", { name: "전체" }).click();
    expect(await axe(page), "요청 목록").toEqual([]);
    const first = page.locator('a[href^="/admin/wiki-requests/"]').first();
    if (await first.count()) {
      await first.click();
      await expect(page.getByRole("heading", { name: /수정 요청 #/ })).toBeVisible();
      expect(await axe(page), "요청 검토").toEqual([]);
    }
  });
});
