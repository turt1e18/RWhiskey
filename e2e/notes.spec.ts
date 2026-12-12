import { expect, type APIRequestContext } from "@playwright/test";
import { monthGrid, seoulToday, shiftMonth } from "../src/lib/notes/calendar";
import { TAG, api, createEntry, removeEntries, rolePage, saveNew, testA as test, warm, re, anonContext } from "./support/ui";

// 시음 노트 v2(/notes/mine, /notes/new, /notes/[id]). 사진 업로드는 범위 밖.
// 앱은 "자유/구조화" 모드 전환이 없다: 한 폼에서 메모만 쓰거나 "향·맛·여운 나눠 적기"를 펼쳐 쓴다. 위스키는 직접 입력만 있다(검색·선택 목록 미구현).
test.describe.configure({ mode: "serial" });

const ids: number[] = [];
let a: APIRequestContext;
let freeId = 0;
let structId = 0;
const POST_ENTRY = (r: { url(): string; method(): string }) => r.url().endsWith("/api/tasting-entries") && r.method() === "POST";

test.beforeAll(async () => { test.setTimeout(300_000); a = await api("a"); await warm(a, ["/notes/new", "/notes/mine", "/notes/1"]); });
test.afterAll(async () => { await removeEntries(a, ids); await a.dispose(); });

/** 필터 버튼을 열어 고른 뒤 '조회'를 누른다. */
async function applyFilter(page: import("@playwright/test").Page, ...labels: string[]) {
  await page.getByRole("button", { name: "필터" }).click();
  for (const label of labels) await page.getByRole("form", { name: "필터" }).getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("button", { name: "조회", exact: true }).click();
}

test.describe("TN 시음 노트", () => {
  test("TN-01 자유 기록(메모만) 저장 → 상세에 표시, 기본은 나만 보기", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill(`${TAG} 자유 기록`);
    await page.getByLabel(/한 잔의 메모/).fill(`${TAG} 자유 메모 한 줄`);
    freeId = await saveNew(page, ids);
    await expect(page).toHaveURL(new RegExp(`/notes/${freeId}$`));
    await expect(page.getByText(`${TAG} 자유 메모 한 줄`)).toBeVisible();
    await expect(page.getByText(/나만 보기/).first()).toBeVisible();
    const row = await (await a.get(`/api/tasting-entries/${freeId}`)).json();
    expect(row.visibility).toBe("PRIVATE");
    expect(row.memo).toBe(`${TAG} 자유 메모 한 줄`);
  });

  test("TN-02 구조화 기록(향·맛·여운·점수·마신 방법) 저장 → 상세 표시", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill(`${TAG} 구조화 기록`);
    await page.getByRole("button", { name: "스트레이트" }).click();
    await page.getByText("향·맛·여운 나눠 적기").click();
    await page.getByLabel("향", { exact: true }).fill(`${TAG} 바닐라`);
    await page.getByLabel("맛", { exact: true }).fill(`${TAG} 달콤`);
    await page.getByLabel("여운", { exact: true }).fill(`${TAG} 길다`);
    await page.getByRole("button", { name: "4점", exact: true }).click();
    await expect(page.getByText("4.0 / 5.0").first()).toBeVisible();
    structId = await saveNew(page, ids);
    await expect(page.getByText(`${TAG} 바닐라`)).toBeVisible();
    await expect(page.getByText(`${TAG} 달콤`)).toBeVisible();
    await expect(page.getByText(`${TAG} 길다`)).toBeVisible();
    await expect(page.getByText("4.0 / 5.0").first()).toBeVisible();
    const row = await (await a.get(`/api/tasting-entries/${structId}`)).json();
    expect([row.rating, row.serving, row.nose]).toEqual([4, "NEAT", `${TAG} 바닐라`]);
  });

  test("TN-03 마실 목록(WISH) 저장 → 필터 '마실 목록'에만 표시", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill(`${TAG} 마실 것`);
    await page.getByLabel(/아직 마시지 않았어요/).check();
    await page.getByRole("button", { name: "마실 목록에 담기" }).click();
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    ids.push(Number(page.url().split("/").pop()));
    await page.goto("/notes/mine?view=wish");
    await expect(page.getByRole("link", { name: re(`${TAG} 마실 것`) })).toBeVisible();
    // 마신 날을 적지 않은 기록은 '날짜 없는 기록'에, 마실 목록은 거기에도 없고 '마실 목록'에만 있다.
    await page.goto("/notes/mine?view=undated");
    await expect(page.getByRole("link", { name: re(`${TAG} 구조화 기록`) })).toBeVisible();
    await expect(page.getByRole("link", { name: re(`${TAG} 마실 것`) })).toHaveCount(0);
  });

  test("TN-04 목록 표시, 기간 주소 유지, 항목 열기 → 상세 → 뒤로 가면 같은 기간", async ({ page }) => {
    const name = `${TAG} 기간 목록`;
    ids.push((await createEntry(a, { whiskeyName: name, tastedOn: seoulToday() })).id);
    await page.goto("/notes/mine");
    await expect(page.getByRole("link", { name: re(name) })).toBeVisible();
    await applyFilter(page, "3일");
    await expect(page).toHaveURL(/days=3/);
    await page.getByRole("link", { name: re(name) }).click();
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await page.goBack();
    await expect(page).toHaveURL(/days=3/);
    await expect(page.getByRole("link", { name: re(name) })).toBeVisible();
  });

  test("TN-05 수정: 메모 변경 → PUT → 상세 갱신·저장 안내, 새로고침 후에도 유지", async ({ page }) => {
    await page.goto(`/notes/${freeId}`);
    await page.getByRole("button", { name: "수정", exact: true }).click();
    await page.getByLabel(/한 잔의 메모/).fill(`${TAG} 수정된 메모`);
    const put = page.waitForResponse((r) => r.url().endsWith(`/api/tasting-entries/${freeId}`) && r.request().method() === "PUT");
    await page.getByRole("button", { name: "기록 저장" }).click();
    expect((await put).status()).toBe(200);
    await expect(page.getByText("기록을 저장했어요")).toBeVisible();
    await expect(page.getByText(`${TAG} 수정된 메모`)).toBeVisible();
    await page.reload();
    await expect(page.getByText(`${TAG} 수정된 메모`)).toBeVisible();
  });

  test("TN-06 공개 ↔ 비공개 전환: 상태 문구와 서버 값 반영", async ({ page }) => {
    await page.goto(`/notes/${freeId}`);
    for (const [pub, text, value] of [[true, "라운지에 공개 중", "PUBLIC"], [false, "나만 보기", "PRIVATE"]] as const) {
      await page.getByRole("button", { name: "수정", exact: true }).click();
      const box = page.getByLabel("시음 노트 라운지에 공개하기");
      if (pub) await box.check(); else await box.uncheck();
      await page.getByRole("button", { name: "기록 저장" }).click();
      await expect(page.getByText("기록을 저장했어요")).toBeVisible();
      await expect(page.getByText(text).first()).toBeVisible();
      expect((await (await a.get(`/api/tasting-entries/${freeId}`)).json()).visibility).toBe(value);
    }
  });

  test("TN-07 입력 검증: 이름 비움 → 안내 문구, 저장 요청 없음", async ({ page }) => {
    await page.goto("/notes/new");
    let posts = 0;
    page.on("request", (r) => { if (POST_ENTRY(r)) posts++; });
    await page.getByRole("button", { name: "기록 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "위스키 이름을 적어 주세요." })).toBeVisible();
    expect(posts).toBe(0);
  });

  test("TN-08 길이 제한: 메모 2001자·이름 256자 → 입력 차단(maxLength), 한도 초과 값은 저장되지 않음", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill("가".repeat(256));
    await page.getByLabel(/한 잔의 메모/).fill("나".repeat(2001));
    const memoLen = (await page.getByLabel(/한 잔의 메모/).inputValue()).length;
    const nameLen = (await page.getByLabel("위스키 이름").inputValue()).length;
    test.info().annotations.push({ type: "observed", description: `입력 후 길이 메모=${memoLen}, 이름=${nameLen}` });
    expect(memoLen).toBeLessThanOrEqual(2000);
    expect(nameLen).toBeLessThanOrEqual(255);
    await expect(page.getByText(/\d+ \/ 2000/)).toBeVisible();
    // 서버 직접 호출: 한도 초과는 400 이어야 한다
    const over = await a.post("/api/tasting-entries", { data: { clientKey: crypto.randomUUID(), status: "TASTED", whiskeyName: `${TAG} 초과`, memo: "나".repeat(2001), visibility: "PRIVATE" } });
    test.info().annotations.push({ type: "observed", description: `API 메모 2001자 → ${over.status()}` });
    expect(over.status()).toBe(400);
  });

  test("TN-09 저장 버튼 연타 → POST 1건, 노트 1개만 생성", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill(`${TAG} 연타`);
    let posts = 0;
    page.on("request", (r) => { if (POST_ENTRY(r)) posts++; });
    const res = page.waitForResponse((r) => POST_ENTRY(r.request()));
    await page.getByRole("button", { name: "기록 저장" }).dblclick();
    ids.push((await (await res).json()).id);
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    expect(posts).toBe(1);
    const mine = await (await a.get("/api/tasting-entries")).json();
    expect(mine.items.filter((e: { whiskeyName: string }) => e.whiskeyName === `${TAG} 연타`)).toHaveLength(1);
  });

  test("TN-10 저장 실패(서버 500 모의) → 오류 안내, 입력값 보존, 재시도 성공", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill(`${TAG} 재시도`);
    await page.getByLabel(/한 잔의 메모/).fill(`${TAG} 보존 메모`);
    let fail = true;
    await page.route("**/api/tasting-entries", (route) => {
      if (route.request().method() === "POST" && fail) return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
      return route.fallback();
    });
    await page.getByRole("button", { name: "기록 저장" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /못했어요/ })).toBeVisible();
    await expect(page.getByLabel("위스키 이름")).toHaveValue(`${TAG} 재시도`);
    await expect(page.getByLabel(/한 잔의 메모/)).toHaveValue(`${TAG} 보존 메모`);
    fail = false;
    await saveNew(page, ids);
    await expect(page.getByText(`${TAG} 보존 메모`)).toBeVisible();
  });

  test("TN-11 타인(b) 접근 차단: 비공개 노트 읽기·수정·삭제 불가, 원본 유지", async ({ browser }, info) => {
    // 대조군: 소유자 a 의 같은 방식 PUT 은 성공해야 한다(CSRF 등 다른 이유의 거부와 구분).
    const body = { status: "TASTED", whiskeyName: `${TAG} 구조화 기록`, whiskeyNameEn: null, tastedOn: null, serving: "NEAT", memo: null, nose: `${TAG} 바닐라`, palate: `${TAG} 달콤`, finish: `${TAG} 길다`, rating: 4, visibility: "PRIVATE" };
    expect((await a.put(`/api/tasting-entries/${structId}`, { data: body })).status()).toBe(200);
    const b = await api("b");
    const read = await b.get(`/api/tasting-entries/${structId}`);
    const put = await b.put(`/api/tasting-entries/${structId}`, { data: { ...body, memo: `${TAG} 탈취` } });
    const del = await b.delete(`/api/tasting-entries/${structId}`);
    info.annotations.push({ type: "observed", description: `b → GET ${read.status()} PUT ${put.status()} DELETE ${del.status()}` });
    for (const r of [read, put, del]) expect(r.ok()).toBeFalsy();
    expect(read.status()).toBe(404);
    const after = await (await a.get(`/api/tasting-entries/${structId}`)).json();
    expect(after.memo).toBeNull();
    const { ctx, page } = await rolePage(browser, "b", info.project.use as Record<string, unknown>);
    await page.goto(`/notes/${structId}`);
    await expect(page.getByText(/기록을 찾지 못했어요/)).toBeVisible();
    await expect(page.getByText(`${TAG} 바닐라`)).toHaveCount(0);
    await ctx.close();
    await b.dispose();
  });

  test("TN-15 함께 먹은 음식: 있음·이름 저장 → 상세 표시 → 수정에서 없음으로 바꾸면 '없음'", async ({ page }) => {
    await page.goto("/notes/new");
    await page.getByLabel("위스키 이름").fill(`${TAG} 페어링`);
    const pairing = page.getByRole("group", { name: /함께 먹은 음식/ });
    await expect(page.getByLabel("함께 먹은 음식 이름")).toHaveCount(0);
    await pairing.getByRole("button", { name: "있음" }).click();
    await page.getByLabel("함께 먹은 음식 이름").fill("다크 초콜릿");
    await saveNew(page, ids);
    await expect(page.getByRole("definition").filter({ hasText: "다크 초콜릿" })).toBeVisible();
    await page.getByRole("button", { name: "수정" }).click();
    await expect(page.getByLabel("함께 먹은 음식 이름")).toHaveValue("다크 초콜릿");
    await pairing.getByRole("button", { name: "없음" }).click();
    await page.getByRole("button", { name: "기록 저장" }).click();
    await expect(page.getByRole("definition").filter({ hasText: /^없음$/ })).toBeVisible();
    await expect(page.getByText("다크 초콜릿")).toHaveCount(0);
  });

  test("TN-12 비로그인: 화면은 로그인 안내, API 는 401/403", async ({ browser }) => {
    const ctx = await anonContext(browser);
    const page = await ctx.newPage();
    await page.goto("/notes/mine");
    await expect(page.getByRole("link", { name: "로그인하러 가기" })).toBeVisible();
    await ctx.close();
    const anon = await api();
    expect([401, 403]).toContain((await anon.get("/api/tasting-entries")).status());
    expect([401, 403]).toContain((await anon.get(`/api/tasting-entries/${freeId}`)).status());
    await anon.dispose();
  });

  test("TN-13 잘못된 주소 /notes/abc, 없는 id → 찾지 못했다는 안내", async ({ page }) => {
    await page.goto("/notes/abc");
    await expect(page.getByText(/기록을 찾지 못했어요/)).toBeVisible();
    await page.goto("/notes/999999999");
    await expect(page.getByText(/기록을 찾지 못했어요/)).toBeVisible();
  });

  test("TN-14 삭제: '그대로 두기'는 유지, '지우기'는 DELETE 후 목록 이동·404", async ({ page }) => {
    // R4: 내 기록 목록에서 열었으면 삭제 뒤 목록으로 돌아간다(마신 날 없는 기록은 '날짜 없는 기록' 보기).
    await page.goto("/notes/mine?view=undated");
    await page.getByRole("link", { name: re(`${TAG} 구조화 기록`) }).click();
    await expect(page).toHaveURL(new RegExp(`/notes/${structId}$`));
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("button", { name: "그대로 두기" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect((await a.get(`/api/tasting-entries/${structId}`)).status()).toBe(200);
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    const del = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().endsWith(`/api/tasting-entries/${structId}`));
    await page.getByRole("button", { name: "지우기" }).click();
    expect((await del).status()).toBeLessThan(300);
    await expect(page).toHaveURL(/\/notes\/mine/);
    await expect(page.getByRole("link", { name: re(`${TAG} 구조화 기록`) })).toHaveCount(0);
    expect((await a.get(`/api/tasting-entries/${structId}`)).status()).toBe(404);
  });
});

test.describe("CAL 테이스팅 캘린더", () => {
  const today = seoulToday();
  const thisMonth = today.slice(0, 7);
  const prev = shiftMonth(thisMonth, -1);
  const prev2 = shiftMonth(thisMonth, -2);
  const title = (month: string) => `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`;
  const cell = (day: string) => new RegExp(`^${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일, `);
  const dayList = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "조회한 기록" });

  test("CAL-01 오늘 기록 → 달력 오늘 칸 → 그날 목록 → 상세 → 뒤로 가면 같은 달·날짜", async ({ page }) => {
    const name = `${TAG} 달력 오늘`;
    const entry = await createEntry(a, { whiskeyName: name, tastedOn: today, rating: 4.5 });
    ids.push(entry.id);
    await page.goto("/notes/mine");
    await expect(page.getByRole("heading", { name: title(thisMonth) })).toBeVisible();
    const button = page.getByRole("button", { name: cell(today) });
    await expect(button).toHaveAttribute("aria-current", "date");
    await expect(button).toHaveAccessibleName(/(위스키|칵테일) \d+건$/);
    await button.click();
    await expect(dayList(page).getByRole("link", { name: re(name) })).toContainText("4.5점");
    await dayList(page).getByRole("link", { name: re(name) }).click();
    await expect(page).toHaveURL(new RegExp(`/notes/${entry.id}$`));
    await page.getByRole("link", { name: "← 뒤로" }).click();
    await expect(page).toHaveURL(new RegExp(`/notes/mine\\?day=${today}&days=1`));
    await expect(dayList(page).getByRole("link", { name: re(name) })).toBeVisible();
  });

  test("CAL-02 지난달 1일 → 이 날 위스키 기록 → 마신 날이 채워짐 → 저장 → 달력에 표시", async ({ page }) => {
    const day = `${prev}-01`;
    const name = `${TAG} 달력 지난달`;
    await page.goto("/notes/mine");
    await page.getByRole("button", { name: "이전 달" }).click();
    await expect(page.getByRole("heading", { name: title(prev) })).toBeVisible();
    await page.getByRole("button", { name: cell(day) }).click();
    await expect(page).toHaveURL(new RegExp(`day=${day}`));
    await page.getByRole("link", { name: "+ 기록하기" }).click();
    await expect(page).toHaveURL(new RegExp(`/notes/new\\?date=${day}`));
    await expect(page.getByLabel(/마신 날/)).toHaveValue(day);
    await page.getByLabel("위스키 이름").fill(name);
    await saveNew(page, ids);
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await page.goto(`/notes/mine?month=${prev}&day=${day}&days=1`);
    await expect(dayList(page).getByRole("link", { name: re(name) })).toBeVisible();
  });

  test("CAL-03 잘못된 달·날짜 주소 → 이번 달, 오류 없음 / 미래 날짜 새 기록은 빈 칸", async ({ page }) => {
    await page.goto("/notes/mine?month=2026-13&day=abc");
    await expect(page.getByRole("heading", { name: title(thisMonth) })).toBeVisible();
    await expect(page.getByRole("button", { name: "다음 달" })).toBeDisabled();
    await expect(page.getByRole("button", { name: cell(today) })).toBeVisible();
    await expect(page.getByRole("button", { name: cell(today) })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("alert").filter({ hasText: /못했어요/ })).toHaveCount(0);
    await page.goto("/notes/new?date=2099-01-01");
    await expect(page.getByLabel(/마신 날/)).toHaveValue("");
  });

  test("CAL-04 달력 조회 500 → 실패 안내·다시 불러오기, 빈 달력 없음 → 해제 후 정상", async ({ page }) => {
    let fail = true;
    await page.route("**/api/tasting-entries/calendar**", (route) => fail ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : route.fallback());
    await page.goto("/notes/mine");
    await expect(page.getByRole("alert").filter({ hasText: "불러오지 못했어요" })).toBeVisible();
    await expect(page.getByRole("button", { name: cell(today) })).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await expect(page.getByRole("button", { name: cell(today) })).toBeVisible();
  });

  test("CAL-05 달력 조회 401 → 로그인 안내, 빈 달력 없음", async ({ page }) => {
    await page.route("**/api/tasting-entries/calendar**", (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
    await page.goto("/notes/mine");
    await expect(page.getByRole("link", { name: "새 탭에서 로그인" })).toBeVisible();
    await expect(page.getByRole("button", { name: cell(today) })).toHaveCount(0);
  });

  test("CAL-06 달을 연달아 넘겨도 늦게 온 이전 달 응답은 버리고 제목과 기록의 달이 일치", async ({ page }) => {
    for (const [month, name] of [[prev, `${TAG} 한 달 전`], [prev2, `${TAG} 두 달 전`]]) ids.push((await createEntry(a, { whiskeyName: name, tastedOn: `${month}-15` })).id);
    await page.route(`**/api/tasting-entries/calendar?month=${prev2}`, async (route) => { await new Promise((r) => setTimeout(r, 2000)); await route.fallback(); });
    await page.goto("/notes/mine");
    const heading = page.getByRole("heading", { level: 2 });
    await page.getByRole("button", { name: "이전 달" }).click();
    await expect(heading).toHaveText(title(prev));
    await page.getByRole("button", { name: "이전 달" }).click();
    await expect(heading).toHaveText(title(prev2));
    await page.getByRole("button", { name: "다음 달" }).click();
    await expect(heading).toHaveText(title(prev));
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: cell(`${prev}-15`) }).click();
    await expect(dayList(page).getByRole("link", { name: re(`${TAG} 한 달 전`) })).toBeVisible();
    await expect(dayList(page).getByRole("link", { name: re(`${TAG} 두 달 전`) })).toHaveCount(0);
    expect(monthGrid(prev).filter(Boolean).length).toBe(await page.getByRole("button", { name: /^\d+월 \d+일, / }).count());
  });

  test("CAL-07 날짜 없는 기록은 '날짜 없음' 기간에, 375px에서 가로 스크롤 없고 칸 44px", async ({ page, isMobile }) => {
    // 데스크톱 창은 스크롤바가 폭을 차지해 실제 휴대폰과 다르다.
    test.skip(!isMobile, "휴대폰·태블릿 설정에서만 잰다");
    const name = `${TAG} 날짜 없음`;
    ids.push((await createEntry(a, { whiskeyName: name })).id);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/notes/mine");
    await applyFilter(page, "날짜 없는 기록");
    await expect(page.getByRole("link", { name: re(name) })).toBeVisible();
    const box = (await page.getByRole("button", { name: cell(today) }).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // 가장자리 열이 화면 밖으로 밀리지 않아야 한다.
    expect(await page.evaluate(() => [...document.querySelectorAll('button[aria-label*="일, "]')].filter((cell) => { const r = cell.getBoundingClientRect(); return r.left < -0.5 || r.right > window.innerWidth + 0.5; }).length)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("CAL-08 하루 기록이 많으면 목록이 스크롤되어 마지막 항목까지 보인다", async ({ page, isMobile }) => {
    const day = `${prev2}-20`;
    for (let i = 1; i <= 18; i++) ids.push((await createEntry(a, { whiskeyName: `${TAG} 스크롤 ${i}`, tastedOn: day })).id);
    await page.goto(`/notes/mine?month=${prev2}&day=${day}&days=1`);
    const rows = dayList(page).getByRole("link");
    await expect(rows).toHaveCount(18);
    await expect(rows.last()).not.toBeInViewport();
    // 실제 휠: 넓은 화면은 목록 칸이, 좁은 화면은 페이지가 움직인다. 휴대폰 WebKit은 휠이 없어 스크롤로 대신한다.
    if (isMobile) await rows.last().scrollIntoViewIfNeeded();
    else {
      await rows.first().hover();
      await page.mouse.wheel(0, 5000);
    }
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("link", { name: "+ 기록하기" })).toBeInViewport();
  });

  test("CAL-09 필터 버튼으로 주종을 골라 조회, 옛 전체 기록 주소는 내 기록으로 보낸다", async ({ page }) => {
    await page.goto("/notes/entries");
    await expect(page).toHaveURL(/\/notes\/mine/);
    const day = `${prev2}-21`;
    ids.push((await createEntry(a, { whiskeyName: `${TAG} 탭 위스키`, tastedOn: day })).id);
    ids.push((await createEntry(a, { whiskeyName: `${TAG} 탭 칵테일`, tastedOn: day, beverageType: "COCKTAIL" })).id);
    await page.goto(`/notes/mine?month=${prev2}&day=${day}&days=1`);
    await expect(dayList(page).getByRole("link", { name: re(`${TAG} 탭 위스키`) })).toBeVisible();
    await applyFilter(page, "칵테일");
    await expect(page).toHaveURL(/type=COCKTAIL/);
    await expect(dayList(page).getByRole("link", { name: re(`${TAG} 탭 칵테일`) })).toBeVisible();
    await expect(dayList(page).getByRole("link", { name: re(`${TAG} 탭 위스키`) })).toHaveCount(0);
  });

  test("CAL-10 기간(1·3·15·30일)은 기준일부터 거슬러 오르고, 정렬 버튼이 순서를 바꾼다", async ({ page }) => {
    const ago = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    const [now, old, older] = [`${TAG} 기간 오늘`, `${TAG} 기간 닷새 전`, `${TAG} 기간 마흔 날 전`];
    ids.push((await createEntry(a, { whiskeyName: now, tastedOn: today })).id);
    ids.push((await createEntry(a, { whiskeyName: old, tastedOn: ago(5) })).id);
    ids.push((await createEntry(a, { whiskeyName: older, tastedOn: ago(40) })).id);
    await page.goto("/notes/mine?days=3");
    await expect(dayList(page).getByRole("link", { name: re(now) })).toBeVisible();
    await expect(dayList(page).getByRole("link", { name: re(old) })).toHaveCount(0);
    await applyFilter(page, "15일");
    await expect(dayList(page).getByRole("link", { name: re(old) })).toBeVisible();
    const order = async () => { const names = await dayList(page).getByRole("link").allTextContents(); return names.findIndex((t) => t.includes(now)) - names.findIndex((t) => t.includes(old)); };
    expect(await order()).toBeLessThan(0);
    await applyFilter(page, "오래된 순");
    await expect(page).toHaveURL(/order=asc/);
    expect(await order()).toBeGreaterThan(0);
    await expect(dayList(page).getByRole("link", { name: re(older) })).toHaveCount(0);
    // 기간을 풀면 아무것도 사라지지 않는다: 40일 전 기록도 그대로 보인다.
    await applyFilter(page, "전체 기간");
    await expect(page).not.toHaveURL(/days=/);
    await expect(dayList(page).getByRole("link", { name: re(older) })).toBeVisible();
  });

  test("CAL-11 필터가 없으면 모든 기록을 최신 순으로: 기간 제한 없이 마실 목록·날짜 없는 기록도 함께", async ({ page }) => {
    const name = `${TAG} 전체 최신`;
    ids.push((await createEntry(a, { whiskeyName: name, tastedOn: today })).id);
    await page.goto("/notes/mine");
    await expect(page.getByText(/^전체 기록$/)).toBeVisible();
    await expect(page.getByRole("button", { name: "필터" })).not.toContainText(/\d/);
    await expect(dayList(page).getByRole("link").first()).toContainText(name);
  });
});

test.describe("BOOK 첫 화면은 목차, 내가 쓴 기록은 달력", () => {
  test("BOOK-1 목차 세 갈래 → 내가 쓴 기록(달력·기간·정렬·필터), 기록하기 버튼은 하나", async ({ page }) => {
    await page.goto("/notes");
    await expect(page.getByRole("heading", { level: 1, name: "테이스팅 노트" })).toBeVisible();
    const menu = page.getByRole("main").getByRole("link");
    await expect(menu).toHaveCount(3);
    await expect(menu.nth(0)).toContainText("내가 쓴 기록");
    await expect(menu.nth(1)).toContainText("좋아요한 글");
    await expect(menu.nth(2)).toContainText("추천으로 만난 한 잔");
    await menu.nth(0).click();
    await expect(page).toHaveURL(/\/notes\/mine$/);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(/^\d+년 \d+월$/);
    // 기간·정렬·주종은 필터 버튼 안에만 있다(목록 위에 늘어놓지 않는다).
    await expect(page.getByRole("button", { name: "필터" })).toHaveAttribute("aria-expanded", "false");
    for (const n of ["1일", "3일", "15일", "30일", "오래된 순", "칵테일"]) await expect(page.getByRole("button", { name: n, exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "필터" }).click();
    for (const n of ["전체 기간", "1일", "3일", "15일", "30일", "최신 순", "오래된 순", "칵테일", "마실 목록"]) await expect(page.getByRole("form", { name: "필터" }).getByRole("button", { name: n, exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "+ 기록하기" })).toHaveCount(1);
    for (const gone of ["위스키 기록", "칵테일 기록"]) await expect(page.getByRole("link", { name: gone })).toHaveCount(0);
    await page.getByRole("link", { name: "← 테이스팅 노트" }).click();
    await expect(page).toHaveURL(/\/notes$/);
  });
});

test.describe("ROUTE 뒤로 = 왔던 곳, 바로 들어오면 상위 화면", () => {
  const today = seoulToday();
  const month = today.slice(0, 7);
  const pill = (page: import("@playwright/test").Page) => page.getByRole("link", { name: "← 뒤로" });
  const calendarUrl = new RegExp(`/notes/mine\\?month=${month}&day=${today}&days=1$`);
  const openDay = async (page: import("@playwright/test").Page) => {
    await page.goto(`/notes/mine?month=${month}&day=${today}&days=1`);
    await expect(page.getByRole("region", { name: "조회한 기록" })).toBeVisible();
  };

  test("R1·R2 상세·새 기록의 뒤로/취소는 달력으로, 그 뒤 브라우저 뒤로가 되돌아가지 않는다", async ({ page }) => {
    const name = `${TAG} 경로 상세`;
    ids.push((await createEntry(a, { whiskeyName: name, tastedOn: today })).id);
    await page.goto("/notes/likes");
    await openDay(page);
    await page.getByRole("link", { name: re(name) }).click();
    await pill(page).click();
    await expect(page).toHaveURL(calendarUrl);
    await page.goBack();
    await expect(page).toHaveURL(/\/notes\/likes$/);
    await openDay(page);
    for (const leave of ["취소", "pill"]) {
      await page.getByRole("link", { name: "+ 기록하기" }).click();
      await expect(page).toHaveURL(/\/notes\/new\?/);
      await (leave === "pill" ? pill(page) : page.getByRole("button", { name: "취소" })).click();
      await expect(page).toHaveURL(calendarUrl);
    }
  });

  test("R3·R4 달력에서 쓴 기록은 저장 뒤 뒤로·삭제가 달력으로", async ({ page }) => {
    const name = `${TAG} 경로 저장`;
    await openDay(page);
    await page.getByRole("link", { name: "+ 기록하기" }).click();
    await page.getByLabel("위스키 이름").fill(name);
    await saveNew(page, ids);
    await expect(page).toHaveURL(/\/notes\/\d+$/);
    await pill(page).click();
    await expect(page).toHaveURL(calendarUrl);
    await page.getByRole("link", { name: re(name) }).click();
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    await page.getByRole("button", { name: "지우기" }).click();
    await expect(page).toHaveURL(calendarUrl);
    await expect(page.getByRole("link", { name: re(name) })).toHaveCount(0);
  });

  test("R6·R8 주소로 바로 들어오면 상위 화면으로, 추천 화면에 옛 안내 없음", async ({ page }) => {
    const entry = await createEntry(a, { whiskeyName: `${TAG} 경로 직접`, tastedOn: today });
    ids.push(entry.id);
    await page.goto(`/notes/${entry.id}`);
    await page.getByRole("link", { name: "← 내 기록" }).click();
    await expect(page).toHaveURL(calendarUrl);
    await page.goto("/notes?section=recommended");
    await expect(page.getByRole("heading", { level: 1, name: "추천으로 만난 한 잔" })).toBeVisible();
    await expect(page.getByText("우측의 위스키를 선택하면")).toHaveCount(0);
    await page.getByRole("navigation", { name: "시음 노트 메뉴" }).getByRole("link", { name: "내가 쓴 기록" }).click();
    await expect(page).toHaveURL(/\/notes\/mine$/);
  });
});
