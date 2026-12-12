import apiClient, { ApiResponseError } from "./apiClient";
import type { NotePhoto } from "@/lib/notes/notePhoto";
import { entryFailure, type Beverage, type EntryAction, type EntryStatus, type ReportReason, type SaveFailure, type TastingLikePage, type TastingEntry, type TastingEntryPage, type TastingEntryRequest } from "@/lib/notes/entryDraft";

const base = "/api/tasting-entries";
export type LoungeSort = "popular" | "latest";
// 응답이 오지 않는 요청이 "저장 중…"에 머물지 않게 한다.
const timeoutMs = 15_000;

export type TastingCalendarItem = { id: number; whiskeyName: string; tastedOn: string | null; rating: number | null; beverageType?: Beverage };

/** 통합 시음 노트 API. 구 notesApi(/api/notes)와 별개다. */
export const tastingEntryApi = {
  create: (body: TastingEntryRequest) => apiClient<TastingEntry>(base, { method: "POST", body: JSON.stringify(body), timeoutMs }),
  mine: (status: EntryStatus | null, cursor: string | null, type: Beverage | null = null) => {
    const query = new URLSearchParams({ ...(status && { status }), ...(type && { type }), ...(cursor && { cursor }) }).toString();
    return apiClient<TastingEntryPage>(query ? `${base}?${query}` : base, { method: "GET", timeoutMs });
  },
  /** 그 달("YYYY-MM")에 마신 내 기록. null이면 마신 날이 없는 기록. */
  calendar: (month: string | null) =>
    apiClient<{ items: TastingCalendarItem[] }>(month ? `${base}/calendar?${new URLSearchParams({ month })}` : `${base}/calendar`, { method: "GET", timeoutMs }),
  /** 이 추천(출처)으로 내가 이미 쓴 노트. 없으면 404(ApiResponseError). */
  bySource: (kind: string, ref: string) => apiClient<TastingEntry>(`${base}/by-source?${new URLSearchParams({ kind, ref })}`, { method: "GET", timeoutMs }),
  get: (id: number) => apiClient<TastingEntry>(`${base}/${id}`, { method: "GET", timeoutMs }),
  replace: (id: number, body: TastingEntryRequest) => apiClient<TastingEntry>(`${base}/${id}`, { method: "PUT", body: JSON.stringify(body), timeoutMs }),
  remove: (id: number) => apiClient<null>(`${base}/${id}`, { method: "DELETE", emptyBodyAsNull: true, timeoutMs }),
  lounge: (sort: LoungeSort, cursor: string | null) =>
    apiClient<TastingEntryPage>(`/api/lounge/entries?${new URLSearchParams({ sort, ...(cursor && { cursor }) })}`, { method: "GET", timeoutMs }),
  like: (id: number) => apiClient<null>(`${base}/${id}/like`, { method: "PUT", emptyBodyAsNull: true, timeoutMs }),
  unlike: (id: number) => apiClient<null>(`${base}/${id}/like`, { method: "DELETE", emptyBodyAsNull: true, timeoutMs }),
  /** 내가 좋아요한 글(최근 순). */
  likes: (cursor: string | null) =>
    apiClient<TastingLikePage>(cursor ? `${base}/likes?${new URLSearchParams({ cursor })}` : `${base}/likes`, { method: "GET", timeoutMs }),
  /** 사진 한 장(브라우저가 줄인 JPEG). 사진 처리 시간이 있어 시간 제한을 넉넉히 둔다. */
  uploadPhoto: (id: number, jpeg: Blob) => {
    const form = new FormData();
    form.append("file", jpeg, "photo.jpg");
    return apiClient<NotePhoto>(`${base}/${id}/photos`, { method: "POST", body: form, timeoutMs: 45_000 });
  },
  removePhoto: (id: number, photoId: string) => apiClient<null>(`${base}/${id}/photos/${photoId}`, { method: "DELETE", emptyBodyAsNull: true, timeoutMs }),
  reorderPhotos: (id: number, photoIds: string[]) =>
    apiClient<NotePhoto[]>(`${base}/${id}/photos/order`, { method: "PUT", body: JSON.stringify({ photoIds }), timeoutMs }),
  report: (id: number, reason: ReportReason) =>
    apiClient<null>(`${base}/${id}/report`, { method: "POST", body: JSON.stringify({ reason }), emptyBodyAsNull: true, timeoutMs }),
};

/** 사진 요청 실패의 상태 코드와 서버 코드. 연결 실패는 status null. */
export function photoErrorParts(error: unknown): { status: number | null; code: string | null } {
  if (!(error instanceof ApiResponseError)) return { status: null, code: null };
  const code = typeof error.data === "object" && error.data !== null && "code" in error.data ? String((error.data as { code: unknown }).code) : null;
  return { status: error.status, code };
}

export function describeEntryError(error: unknown, action: EntryAction): SaveFailure {
  if (!(error instanceof ApiResponseError)) return entryFailure(null, null, action);
  const code = typeof error.data === "object" && error.data !== null && "code" in error.data ? String((error.data as { code: unknown }).code) : null;
  return entryFailure(error.status, code, action);
}
