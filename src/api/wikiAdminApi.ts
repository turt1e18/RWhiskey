import apiClient from './apiClient';
import type { FigureInput } from '@/lib/wiki/figures';

// Operator wiki API (W3·W4, API_STATUS 2026-12-07). Every call needs an operator session; the BE answers 401/403 otherwise.
export type WikiType = 'TERM' | 'GUIDE' | 'COMPARISON';
export type ArticleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ArticleFilter = 'all' | 'draft' | 'published' | 'changed' | 'archived' | 'reviewDue';
export interface SourceInput { title: string; publisher: string; url: string; kind: string; checkedAt: string }
export interface RelatedInput { articleId: number; note: string }
export interface DraftFields {
  type: WikiType; categoryCode: string; titleKo: string; titleEn: string; summary: string; bodyMd: string; seoDescription: string;
  sources: SourceInput[]; related: RelatedInput[]; ctaCode: string; ctaText: string; featuredRank: number | null; reviewedAt: string;
  /** Sent only with the figure flag on; left out, the BE keeps the stored figures (W11). */
  figures?: FigureInput[];
}
/** A stored figure: width/height were copied from the deployed list when it was saved. */
export interface StoredFigure { file: string; section?: string | null; width: number; height: number; alt?: string | null; caption?: string | null; credit?: string | null; license?: string | null }
export interface ListItem {
  id: number; slug: string; status: ArticleStatus; titleKo: string; categoryCode: string; revisionNo?: number | null;
  firstPublishedAt?: string | null; publishedAt?: string | null; reviewedAt?: string | null; reviewDueAt?: string | null;
  hasUnpublishedChanges: boolean; draftUpdatedAt: string;
}
export interface RevisionRef { revNo: number; reason: string; createdAt: string }
export interface PendingRequest { id: number; status: string; problem: string; createdAt: string }
export interface AdminArticle {
  id: number; slug: string; status: ArticleStatus; version: number; type: WikiType; categoryCode: string; titleKo: string;
  titleEn?: string | null; summary?: string | null; bodyMd: string; seoDescription?: string | null;
  sources: Partial<SourceInput>[]; related: { articleId: number; note?: string | null }[]; figures?: StoredFigure[]; ctaCode?: string | null; ctaText?: string | null;
  featuredRank?: number | null; reviewedAt?: string | null; firstPublishedAt?: string | null; draftUpdatedAt: string;
  published?: RevisionRef | null; hasUnpublishedChanges: boolean; aliases: string[]; redirects: string[]; revisions: RevisionRef[];
  unpublishedLinks: string[]; linkedFrom: { id: number; slug: string; titleKo: string }[]; pendingRequests: PendingRequest[];
}
export interface AdminRevision {
  revNo: number; titleKo: string; titleEn?: string | null; summary: string; bodyMd: string; seoDescription?: string | null;
  sources: Partial<SourceInput>[]; related: { articleId: number; note?: string | null }[]; figures?: StoredFigure[]; ctaCode?: string | null; ctaText?: string | null;
  categoryCode: string; type: WikiType; reason: string; createdAt: string;
}
export type RequestStatus = 'SUBMITTED' | 'IN_REVIEW' | 'NEEDS_INFO' | 'ACCEPTED' | 'PARTIALLY_ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
export type RequestFilter = 'open' | 'toApply' | 'done' | 'all';
export interface RequestArticle { id: number; slug: string; titleKo: string }
export interface RequestItem {
  id: number; article: RequestArticle; status: RequestStatus; problem: string; appliedRevisionNo?: number | null;
  changedSinceRequest: boolean; createdAt: string; decidedAt?: string | null;
}
export interface RequestRevision { revNo: number; titleKo: string; summary: string; bodyMd: string; createdAt: string }
export interface AdminRequest {
  id: number; version: number; article: RequestArticle; articleStatus: ArticleStatus; sectionAnchor?: string | null; currentText?: string | null;
  problem: string; suggestion?: string | null; sourceUrl?: string | null; status: RequestStatus; infoReply?: string | null;
  publicReply?: string | null; internalNote?: string | null; appliedRevisionNo?: number | null; createdAt: string; decidedAt?: string | null;
  changedSinceRequest: boolean; baseRevision?: RequestRevision | null; currentRevision?: RequestRevision | null; otherOpen: PendingRequest[];
}
export type Decision = 'IN_REVIEW' | 'NEEDS_INFO' | 'ACCEPTED' | 'PARTIALLY_ACCEPTED' | 'REJECTED';

const send = (method: 'POST' | 'PUT', body: unknown, headers?: Record<string, string>) => ({ method, body: JSON.stringify(body), headers, timeoutMs: 10_000 });
const read = { timeoutMs: 8_000 };
const A = '/api/admin/wiki/articles';
const qs = (p: Record<string, string | undefined>) => {
  const u = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1]));
  return u.size ? `?${u}` : '';
};

export const wikiAdminApi = {
  /** Category names come from the public home API (the admin API returns codes only). */
  categories: () => apiClient<{ categories: { code: string; name: string; count: number }[] }>('/api/wiki/home', read).then((h) => h.categories),
  list: (p: { status?: ArticleFilter; category?: string; q?: string; cursor?: string }) =>
    apiClient<{ items: ListItem[]; nextCursor: string | null }>(`${A}${qs({ ...p, status: p.status === 'all' ? undefined : p.status })}`, read),
  get: (id: number) => apiClient<AdminArticle>(`${A}/${id}`, read),
  create: (body: DraftFields & { slug: string }) => apiClient<AdminArticle>(A, send('POST', body)),
  save: (id: number, body: DraftFields & { version: number }) => apiClient<AdminArticle>(`${A}/${id}`, send('PUT', body)),
  aliases: (id: number, version: number, labels: string[]) => apiClient<AdminArticle>(`${A}/${id}/aliases`, send('PUT', { version, labels })),
  slug: (id: number, version: number, slug: string) => apiClient<AdminArticle>(`${A}/${id}/slug`, send('POST', { version, slug })),
  publish: (id: number, key: string, body: { version: number; reason: string; correctionRequestIds: number[] }) =>
    apiClient<AdminArticle>(`${A}/${id}/publish`, send('POST', body, { 'Idempotency-Key': key })),
  archive: (id: number, version: number, reason: string) => apiClient<AdminArticle>(`${A}/${id}/archive`, send('POST', { version, reason })),
  unarchive: (id: number, version: number) => apiClient<AdminArticle>(`${A}/${id}/unarchive`, send('POST', { version })),
  remove: (id: number, version: number) => apiClient<null>(`${A}/${id}?version=${version}`, { method: 'DELETE', timeoutMs: 10_000, emptyBodyAsNull: true }),
  revision: (id: number, revNo: number) => apiClient<AdminRevision>(`${A}/${id}/revisions/${revNo}`, read),
  restore: (id: number, revNo: number, version: number) => apiClient<AdminArticle>(`${A}/${id}/revisions/${revNo}/restore`, send('POST', { version })),
  requests: (status: RequestFilter, cursor?: string) =>
    apiClient<{ items: RequestItem[]; nextCursor: string | null }>(`/api/admin/wiki/requests${qs({ status, cursor })}`, read),
  request: (id: number) => apiClient<AdminRequest>(`/api/admin/wiki/requests/${id}`, read),
  decide: (id: number, body: { version: number; decision: Decision; publicReply: string; internalNote: string }) =>
    apiClient<AdminRequest>(`/api/admin/wiki/requests/${id}/decision`, send('POST', body)),
};

/** FE route (same origin as this page): clears the public wiki cache. false = the public pages may lag up to an hour. */
export async function revalidateWiki(): Promise<boolean> {
  try {
    const res = await fetch('/api/wiki/revalidate', { method: 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(8_000) });
    return res.ok;
  } catch { return false; }
}
