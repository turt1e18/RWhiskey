// Shared by the public wiki (server) and the admin editor (browser): nothing here may need server-only modules.
export const WIKI_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SERVICE_NOTE = "이 위키는 위스키·칵테일 추천 서비스 ‘데일리 바텐더’가 출처를 확인해 정리합니다.";

/** YYYY-MM-DD in Korea time (BE sends ISO instants or plain dates). */
export const day = (iso?: string | null) =>
  !iso ? "" : /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date(iso));
