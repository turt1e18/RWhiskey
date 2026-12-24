import { test, expect, request as pwRequest, type APIRequestContext, type APIResponse } from "@playwright/test";
import { clearLocalIpLimits, TEST_EMAIL_CODE, newPassword, putEmailCode, redisKeyExists, redisSet, verifyEmailInSession } from "./support/accounts";

// 메일 수신만 건너뛴다(사용자 결정): Redis에 넣은 시험용 코드를 BE에서 실제로 확인받은 뒤 가입·재설정 규칙을 본다.
// 거부는 이유(message)까지 확인한다. 다른 이유로 거부돼도 통과하는 시험이 되지 않게 하기 위해서다.
const NOT_VERIFIED = /이메일 인증이 완료되지 않았/;
const signup = (r: APIRequestContext, email: string, pw: string) =>
  r.post("/api/auth/signup", { data: { email, pw, name: "QA AB", agreedRequired: true, adultConfirmed: true } });
const message = async (res: APIResponse) => (await res.json()).message as string;

test.describe("AB 인증 우회 시험(메일 수신 제외)", () => {
  test.beforeEach(() => clearLocalIpLimits());
  test("AB-01 인증 없이·다른 브라우저의 인증으로 가입 거부 / AB-02 인증 후 가입·중복 거부", async ({ request, baseURL }) => {
    const email = `m3qa-ab-${Date.now()}@example.test`;
    const noVerify = await signup(request, email, newPassword());
    expect(noVerify.ok(), "미인증 가입은 거부").toBe(false);
    expect(await message(noVerify)).toMatch(NOT_VERIFIED);

    redisSet(`email:verify:verified:${email}`, "true", 60);
    expect(await message(await signup(request, email, newPassword())), "세션 표 없는 인증 표시는 무효").toMatch(NOT_VERIFIED);
    await verifyEmailInSession(request, email);
    const stranger = await pwRequest.newContext({ baseURL });
    expect(await message(await signup(stranger, email, newPassword())), "다른 브라우저는 이 인증을 쓰지 못함").toMatch(NOT_VERIFIED);
    await stranger.dispose();

    const ok = await signup(request, email, newPassword());
    expect(ok.ok(), `가입 status ${ok.status()}`).toBe(true);
    await verifyEmailInSession(request, email);
    const dup = await signup(request, email, newPassword());
    test.info().annotations.push({ type: "status", description: `unverified=${noVerify.status()} dup=${dup.status()}` });
    expect(dup.ok(), "중복 가입 거부").toBe(false);
    expect(await message(dup)).not.toMatch(NOT_VERIFIED);
  });

  test("AB-03 짧은 비밀번호 가입 거부(BE 검증)", async ({ request }) => {
    const email = `m3qa-ab-short-${Date.now()}@example.test`;
    await verifyEmailInSession(request, email);
    const res = await signup(request, email, "short1");
    expect(res.ok()).toBe(false);
    expect(await message(res)).toMatch(/8~32자/);
  });

  test("AB-04~08 재설정: 미인증 거부 → 재설정 → 옛 비번 거부·새 비번 성공 → 재사용 거부, 기존 세션·짧은 비번 기록", async ({ request, baseURL }) => {
    const email = `m3qa-ab-reset-${Date.now()}@example.test`;
    const pw1 = newPassword();
    await verifyEmailInSession(request, email);
    expect((await signup(request, email, pw1)).ok()).toBe(true);

    const old = await pwRequest.newContext({ baseURL });
    expect((await old.post("/api/auth/login", { data: { email, pw: pw1 } })).ok()).toBe(true);

    const noVerify = await request.post("/api/auth/reset-password", { data: { email, newPassword: newPassword() } });
    expect(noVerify.ok(), "AB-04 미인증 재설정 거부").toBe(false);
    expect(await message(noVerify)).toMatch(NOT_VERIFIED);

    const pw2 = newPassword();
    await verifyEmailInSession(request, email);
    expect((await request.post("/api/auth/reset-password", { data: { email, newPassword: pw2 } })).status(), "AB-05 재설정").toBe(200);

    const fresh = await pwRequest.newContext({ baseURL });
    expect((await fresh.post("/api/auth/login", { data: { email, pw: pw1 } })).ok(), "AB-06 옛 비번 거부").toBe(false);
    expect((await fresh.post("/api/auth/login", { data: { email, pw: pw2 } })).ok(), "AB-06 새 비번 성공").toBe(true);

    const reuse = await request.post("/api/auth/reset-password", { data: { email, newPassword: newPassword() } });
    expect(reuse.ok(), "AB-07 인증 완료 표시 재사용 거부").toBe(false);
    expect(await message(reuse)).toMatch(NOT_VERIFIED);

    // AB-08 재설정 뒤 기존 세션은 끊겨야 한다(S-3 수정). 정책 기록, BE 짧은 비밀번호 허용 여부, 미존재 계정 응답 차이
    const meOld = await old.get("/api/auth/me");
    const stillIn = !!(meOld.ok() && (await meOld.json().catch(() => ({})))?.uid);
    await verifyEmailInSession(request, email);
    const short = await request.post("/api/auth/reset-password", { data: { email, newPassword: "short1" } });
    const ghost = `m3qa-ghost-${Date.now()}@example.test`;
    await verifyEmailInSession(request, ghost);
    const ghostRes = await request.post("/api/auth/reset-password", { data: { email: ghost, newPassword: newPassword() } });
    test.info().annotations.push({ type: "AB-08", description: `기존세션유지=${stillIn} 짧은비번재설정=${short.status()} 미존재계정=${ghostRes.status()}` });
    await Promise.all([old.dispose(), fresh.dispose()]);
    expect(stillIn, "S-3 재설정 후 기존 세션 무효화").toBe(false);
    expect.soft(short.ok(), "BE가 8자 미만 재설정 거부").toBe(false);
    expect.soft(await message(short)).toMatch(/8자 이상/);
  });

  test("AB-09 로그인 실패 10회 → 맞는 비번도 화면에 시도 초과 안내(429) → 재설정 후 로그인 복구", async ({ page, request, baseURL }) => {
    const email = `m3qa-ab-lock-${Date.now()}@example.test`;
    const pw1 = newPassword();
    await verifyEmailInSession(request, email);
    expect((await signup(request, email, pw1)).ok()).toBe(true);
    const fe = await pwRequest.newContext({ baseURL });
    for (let i = 0; i < 10; i++) expect((await fe.post("/api/auth/login", { data: { email, pw: pw1 + "x" } })).status()).toBe(401);
    await fe.dispose();

    await page.goto("/login");
    await expect(async () => {
      await page.getByLabel("이메일", { exact: true }).fill(email);
      await page.getByLabel("비밀번호").fill(pw1);
      await expect(page.getByLabel("이메일", { exact: true })).toHaveValue(email, { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    const res = page.waitForResponse((r) => r.url().includes("/api/auth/login"));
    await page.getByRole("button", { name: "바 방문" }).click();
    expect((await res).status()).toBe(429);
    await expect(page.getByText(/시도가 너무 많아요/)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    const pw2 = newPassword();
    await verifyEmailInSession(request, email);
    expect((await request.post("/api/auth/reset-password", { data: { email, newPassword: pw2 } })).status()).toBe(200);
    const after = await pwRequest.newContext({ baseURL });
    expect((await after.post("/api/auth/login", { data: { email, pw: pw2 } })).status(), "재설정이 실패 횟수를 지움").toBe(200);
    await after.dispose();
  });

  test("AB-10 인증 코드 5회 오입력 → 코드 폐기, 맞는 코드여도 이후 실패", async ({ request }) => {
    const email = `m3qa-ab-code-${Date.now()}@example.test`;
    putEmailCode(email);
    const messages: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await request.post("/api/auth/email/verify", { data: { email, emailCode: "000000" } });
      messages.push((await r.json()).message);
    }
    expect(messages[3]).not.toMatch(/새 코드/);
    expect(messages[4]).toMatch(/새 코드/);
    expect(redisKeyExists(`email:verify:code:${email}`), "5회째 코드 폐기").toBe(false);
    const late = await request.post("/api/auth/email/verify", { data: { email, emailCode: TEST_EMAIL_CODE } });
    expect((await late.json()).success, "폐기 뒤에는 맞는 코드도 거부").toBe(false);
    expect(redisKeyExists(`email:verify:verified:${email}`)).toBe(false);
  });
});
