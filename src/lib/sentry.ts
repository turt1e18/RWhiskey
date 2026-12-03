import type { Breadcrumb, ErrorEvent, EventHint } from "@sentry/nextjs";

// 브라우저·Next 서버·엣지가 같은 설정을 쓴다. DSN이 없으면(개발·Preview) SDK는 아무것도 보내지 않는다.
// 처리방침(src/app/privacy)의 "오류 정보" 문구와 같은 범위만 보낸다: 오류 내용, 식별 값을 지운 화면 주소, 브라우저·OS, 버전.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const EMAIL = /[^\s@/?#&=]+@[^\s@/?#&=]+\.[a-z]{2,}/gi;

/** 쿼리·해시를 떼고, 경로의 숫자·UUID를 :id로, 이메일 형태를 가린다. 주소가 아닌 문장에도 쓴다. */
export function redact(text: string): string {
  return text
    .replace(/((?:https?:\/\/[^\s/?#]+)?\/[^\s?#]*)[?#]\S*/g, "$1")
    .replace(UUID, ":id")
    .replace(/\/\d+(?=\/|\b)/g, "/:id")
    .replace(EMAIL, "***@***");
}

/** 처리된 흐름의 예상된 실패(인증·한도·입력 오류, 사용자 취소)는 오류 추적 대상이 아니다. */
function expected(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "AbortError") return true;
  const status = (error as { status?: unknown }).status;
  return error.name === "ApiResponseError" && typeof status === "number" && status < 500;
}

export function scrubEvent(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  if (expected(hint.originalException)) return null;
  delete event.user;
  if (event.request) {
    // User-Agent만 남긴다(브라우저·OS 종류). 쿠키·Referer 등 나머지 헤더는 버린다.
    const ua = event.request.headers?.["User-Agent"];
    event.request = { url: event.request.url && redact(event.request.url), method: event.request.method,
      ...(ua ? { headers: { "User-Agent": ua } } : {}) };
  }
  if (event.transaction) event.transaction = redact(event.transaction);
  if (event.message) event.message = redact(event.message);
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = redact(ex.value);
  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb).filter((b): b is Breadcrumb => b !== null);
  return event;
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  // console 로그에는 입력값이 섞일 수 있어 남기지 않는다.
  if (crumb.category === "console") return null;
  const out: Breadcrumb = { ...crumb, message: crumb.message && redact(crumb.message) };
  if (crumb.data) {
    out.data = Object.fromEntries(
      Object.entries(crumb.data).map(([k, v]) => [k, typeof v === "string" ? redact(v) : v]),
    );
  }
  return out;
}

export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: 0,
  sendClientReports: false,
  // v11 기본값은 사용자·쿠키·헤더·본문·쿼리를 모두 수집한다. 전부 끈다.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: ["User-Agent"] }, response: false }, // 브라우저·OS 종류만
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
  ignoreErrors: ["ResizeObserver loop limit exceeded", "ResizeObserver loop completed with undelivered notifications"],
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
  // 방문마다 보내는 세션 집계(BrowserSession)는 끈다. 처리방침대로 오류가 날 때만 전송한다.
  integrations: <T extends { name: string }>(defaults: T[]) => defaults.filter((i) => i.name !== "BrowserSession"),
};
