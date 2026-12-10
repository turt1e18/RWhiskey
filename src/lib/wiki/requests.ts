import type { Decision, RequestStatus } from '@/api/wikiAdminApi';

/**
 * The label requesters and operators both see (design F-7 결정과 반영): the enum stays, applied_revision splits
 * "수락" into "반영 대기" and "반영됨 · 개정판 N".
 */
export function requestLabel(status: RequestStatus, appliedRevisionNo?: number | null): string {
  switch (status) {
    case 'SUBMITTED': return '접수됨';
    case 'IN_REVIEW': return '검토 중';
    case 'NEEDS_INFO': return '추가 정보 요청';
    case 'ACCEPTED': return appliedRevisionNo ? `반영됨 · 개정판 ${appliedRevisionNo}` : '수락 · 반영 대기';
    case 'PARTIALLY_ACCEPTED': return appliedRevisionNo ? `반영됨 · 개정판 ${appliedRevisionNo}` : '일부 수락 · 반영 대기';
    case 'REJECTED': return '반려';
    case 'WITHDRAWN': return '취소됨';
  }
}

export const isOpen = (s: RequestStatus) => s === 'SUBMITTED' || s === 'IN_REVIEW' || s === 'NEEDS_INFO';

export const DECISIONS: [Decision, string][] = [['ACCEPTED', '수락'], ['PARTIALLY_ACCEPTED', '일부 수락'], ['REJECTED', '반려'], ['NEEDS_INFO', '추가 정보 요청']];
/** What the requester will see for each choice (design F-7 검토 화면). */
export const DECISION_SEEN: Record<Decision, string> = {
  ACCEPTED: '요청자에게 ‘수락 · 반영 대기’와 답변이 보여요. 문서를 고쳐 공개할 때 이 요청을 체크하면 ‘반영됨’이 돼요.',
  PARTIALLY_ACCEPTED: '요청자에게 ‘일부 수락 · 반영 대기’와 답변이 보여요. 받아들이지 않은 부분과 이유를 답변에 적어 주세요.',
  REJECTED: '요청자에게 ‘반려’와 답변이 보여요. 요청은 처리 완료로 옮겨져요.',
  NEEDS_INFO: '요청자에게 ‘추가 정보 요청’과 답변이 보이고, 요청자는 한 번 답할 수 있어요.',
  IN_REVIEW: '요청자에게 ‘검토 중’으로 보여요.',
};

/** The paragraph under one "## heading" (the request's section), or the whole body when there is no anchor or it is gone. */
export function sectionOf(md: string, anchor?: string | null): { text: string; found: boolean } {
  if (!anchor) return { text: md, found: false };
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,3}\s/.test(l) && l.replace(/^#+\s*/, '').trim().replace(/\s+/g, '-') === anchor);
  if (start < 0) return { text: md, found: false };
  const end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  return { text: lines.slice(start, end < 0 ? undefined : end).join('\n'), found: true };
}
