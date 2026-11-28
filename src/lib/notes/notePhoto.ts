// 노트 사진: 화면이 쓰는 순수 함수와 타입. node:test로 바로 돌릴 수 있게 브라우저 전역에 의존하지 않는다.

/** 노트 사진 스위치. 꺼져 있으면 사진 칸을 아예 그리지 않는다. */
export const NOTE_PHOTO_ENABLED = process.env.NEXT_PUBLIC_NOTE_PHOTO_ENABLED === "true";

export const PHOTO_LIMIT = 3;
export const PICK_MAX_BYTES = 20 * 1024 * 1024;
export const FULL_EDGE = 1600;

export interface NotePhoto { id: string; thumbUrl: string; fullUrl: string; width: number; height: number }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function signedUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 4096) return false;
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
}

/** 서버가 준 사진 목록에서 모양이 맞는 것만 남긴다(최대 3장). */
export function parsePhotos(raw: unknown): NotePhoto[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is NotePhoto => typeof p === "object" && p !== null &&
    typeof (p as NotePhoto).id === "string" && UUID.test((p as NotePhoto).id) &&
    signedUrl((p as NotePhoto).thumbUrl) && signedUrl((p as NotePhoto).fullUrl) &&
    Number.isInteger((p as NotePhoto).width) && (p as NotePhoto).width > 0 &&
    Number.isInteger((p as NotePhoto).height) && (p as NotePhoto).height > 0).slice(0, PHOTO_LIMIT);
}

/** 긴 변을 edge 안에 맞춘다. 작은 사진은 키우지 않는다. */
export function fitSize(width: number, height: number, edge: number = FULL_EDGE): { width: number; height: number } {
  const ratio = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

const PICKABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

/** 고른 파일을 올리기 전에 확인한다. 문제가 있으면 안내 문구, 없으면 null. */
export function checkPick(file: { type: string; size: number; name: string }, remaining: number): string | null {
  if (remaining <= 0) return `한 기록에는 사진을 ${PHOTO_LIMIT}장까지 붙일 수 있어요.`;
  const type = file.type || (/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name) ? "image/jpeg" : "");
  if (!PICKABLE.has(type)) return "사진 파일(JPG·PNG·WEBP·HEIC)만 올릴 수 있어요.";
  if (file.size > PICK_MAX_BYTES) return "20MB보다 큰 사진은 올릴 수 없어요. 조금 작은 사진을 골라 주세요.";
  return null;
}

/** 사진 요청 실패를 한국어 안내로 바꾼다. status null = 연결 실패. */
export function photoFailure(status: number | null, code: string | null): string {
  if (status === null) return "연결이 끊겨 사진을 올리지 못했어요. 네트워크를 확인한 뒤 다시 시도해 주세요.";
  if (status === 401) return "로그인이 풀렸어요. 새 탭에서 로그인한 뒤 다시 시도해 주세요.";
  if (status === 403) return "요청이 거부됐어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.";
  const known: Record<string, string> = {
    PHOTO_FORMAT: "이 사진은 열 수 없어요. 다른 사진을 골라 주세요.",
    PHOTO_TOO_LARGE: "사진이 너무 커요. 조금 작은 사진을 골라 주세요.",
    PHOTO_ENTRY_LIMIT: `한 기록에는 사진을 ${PHOTO_LIMIT}장까지 붙일 수 있어요.`,
    PHOTO_DAILY_LIMIT: "오늘 올릴 수 있는 사진을 모두 올렸어요. 내일 다시 올려 주세요.",
    PHOTO_STORAGE_UNAVAILABLE: "사진 저장소에 잠시 연결하지 못했어요. 조금 뒤 다시 시도해 주세요.",
    PHOTO_NOT_FOUND: "이미 지운 사진이에요. 화면을 새로고침해 주세요.",
    PHOTO_ORDER_INVALID: "사진 순서를 바꾸지 못했어요. 화면을 새로고침한 뒤 다시 시도해 주세요.",
  };
  if (code && known[code]) return known[code];
  if (status === 404) return "기록을 찾지 못했어요. 이미 지웠거나 다른 계정의 기록일 수 있어요.";
  return "사진을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

/** 배열에서 index 항목을 한 칸 앞으로. 맨 앞이면 그대로. */
export function moveEarlier<T>(list: T[], index: number): T[] {
  if (index <= 0 || index >= list.length) return list;
  const next = [...list];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return next;
}
