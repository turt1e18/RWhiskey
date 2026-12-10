import apiClient from './apiClient';
import type { RequestStatus } from './wikiAdminApi';

/** Member side of wiki correction requests (W4 `/api/wiki/correction-requests`, session + CSRF). */
export interface WikiRequestInput { slug: string; sectionAnchor?: string; currentText?: string; problem: string; suggestion?: string; sourceUrl?: string }
export interface MyWikiRequest {
  id: number; article: { id: number; slug: string; titleKo: string }; sectionAnchor: string | null; currentText: string | null; problem: string;
  suggestion: string | null; sourceUrl: string | null; status: RequestStatus; infoReply: string | null; publicReply: string | null;
  appliedRevisionNo: number | null; canReply: boolean; canWithdraw: boolean; createdAt: string; decidedAt: string | null;
}

const BASE = '/api/wiki/correction-requests';
const post = <T>(path: string, body: unknown) => apiClient<T>(path, { method: 'POST', body: JSON.stringify(body), timeoutMs: 10_000 });

export const wikiRequestApi = {
  submit: (input: WikiRequestInput) => post<{ id: number; status: RequestStatus; createdAt: string }>(BASE, input),
  mine: (cursor?: string) => apiClient<{ items: MyWikiRequest[]; nextCursor: string | null }>(`${BASE}/mine${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { timeoutMs: 8_000 }),
  reply: (id: number, text: string) => post<MyWikiRequest>(`${BASE}/${id}/reply`, { text }),
  withdraw: (id: number) => post<MyWikiRequest>(`${BASE}/${id}/withdraw`, {}),
};
