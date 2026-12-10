import { ApiResponseError } from '@/api/apiClient';
import type { WikiRequestInput } from '@/api/wikiRequestApi';

/** The member's correction request form (design F-6). Limits mirror the BE (WikiRequestService, code points). */
export interface RequestForm { problem: string; sectionAnchor: string; currentText: string; suggestion: string; sourceUrl: string }
export const emptyRequest = (): RequestForm => ({ problem: '', sectionAnchor: '', currentText: '', suggestion: '', sourceUrl: '' });
export const LIMIT = { problem: 2000, currentText: 1000, suggestion: 4000, sourceUrl: 500 } as const;
export const PROBLEM_MIN = 10;

export const chars = (v: string) => [...v.trim()].length;

/** http(s) with a host and no user:password@, like the BE. */
export function urlOk(v: string) {
  const t = v.trim();
  if (!t) return true;
  try { const u = new URL(t); return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname && !u.username && !u.password && t.length <= LIMIT.sourceUrl; }
  catch { return false; }
}

/** Field → sentence for what blocks sending; empty object = ready. */
export function requestIssues(f: RequestForm): Partial<Record<keyof RequestForm, string>> {
  const out: Partial<Record<keyof RequestForm, string>> = {};
  const n = chars(f.problem);
  if (n < PROBLEM_MIN) out.problem = `‘무엇이 잘못됐나요?’를 ${PROBLEM_MIN}자 이상 쓰면 보낼 수 있어요.`;
  else if (n > LIMIT.problem) out.problem = `‘무엇이 잘못됐나요?’는 ${LIMIT.problem.toLocaleString()}자까지 쓸 수 있어요.`;
  if (chars(f.currentText) > LIMIT.currentText) out.currentText = `‘지금 적힌 내용’은 ${LIMIT.currentText.toLocaleString()}자까지예요.`;
  if (chars(f.suggestion) > LIMIT.suggestion) out.suggestion = `‘이렇게 고치면 좋겠어요’는 ${LIMIT.suggestion.toLocaleString()}자까지예요.`;
  if (!urlOk(f.sourceUrl)) out.sourceUrl = '근거 링크는 http:// 또는 https://로 시작하는 주소만 쓸 수 있어요.';
  return out;
}

export function toInput(slug: string, f: RequestForm): WikiRequestInput {
  const opt = (v: string) => v.trim() || undefined;
  return { slug, problem: f.problem.trim(), sectionAnchor: opt(f.sectionAnchor), currentText: opt(f.currentText), suggestion: opt(f.suggestion), sourceUrl: opt(f.sourceUrl) };
}

/** keep: the input is stored in this browser too, so leaving through the offered link loses nothing. */
export type Failure = { message: string; field?: keyof RequestForm; pending?: boolean; authLost?: boolean; csrf?: boolean; keep?: boolean };
const FIELD_NAME: Record<string, string> = { problem: '무엇이 잘못됐나요?', currentText: '지금 적힌 내용', suggestion: '이렇게 고치면 좋겠어요', sourceUrl: '근거 자료 링크', sectionAnchor: '어느 부분인가요?', text: '답변' };

/** BE error → what the member reads. The input always stays on screen. */
export function requestFailure(e: unknown): Failure {
  if (!(e instanceof ApiResponseError)) return { message: '연결이 불안정해 보내지 못했어요. 쓴 내용은 그대로 있어요. 잠시 뒤 다시 보내 주세요.' };
  const d = (e.data ?? {}) as { code?: string; field?: string; message?: string };
  const field = d.field && d.field in FIELD_NAME ? (d.field as keyof RequestForm) : undefined;
  if (e.status === 401) return { message: '로그인이 끝나 보내지 못했어요. 쓴 내용은 이 브라우저에 보관했어요. 다시 로그인하면 이 화면으로 돌아와 이어서 보낼 수 있어요.', authLost: true };
  if (e.status === 403 && String(d.message ?? '').startsWith('보안 확인 정보가 만료')) return { message: '보안 확인 정보가 만료돼 새로 받았어요. 쓴 내용은 그대로 있어요. 한 번 더 눌러 주세요.', csrf: true };
  switch (d.code) {
    case 'REQUEST_PERSONAL_DATA': return { message: `‘${FIELD_NAME[d.field ?? ''] ?? '입력'}’에 이메일이나 전화번호처럼 보이는 부분이 있어요. @가 들어간 곳이나 숫자가 길게 이어진 곳(병·캐스크 번호 등)을 띄어 쓰거나 지우고 다시 보내 주세요.`, field };
    case 'INVALID_REQUEST': return { message: `‘${FIELD_NAME[d.field ?? ''] ?? '입력'}’ 내용을 확인해 주세요. 글자 수나 주소 형식이 맞지 않아요.`, field };
    case 'REQUEST_PENDING': return { message: '이 문서에 아직 처리 중인 내 요청이 있어요. 쓴 내용은 이 브라우저에 보관했어요. 이전 요청을 취소하거나 결정이 난 뒤 이 화면에 다시 오면 이어서 보낼 수 있어요.', pending: true, keep: true };
    case 'RATE_LIMITED': return { message: '오늘 보낼 수 있는 수정 요청을 모두 보냈어요. 쓴 내용은 이 브라우저에 보관했어요. 자정이 지나면 이 화면에서 다시 보낼 수 있어요.', keep: true };
    case 'WIKI_NOT_FOUND': return { message: '이 문서는 지금 공개되어 있지 않아 요청을 받을 수 없어요.' };
    case 'WIKI_DISABLED': return { message: '지금은 위키 수정 요청을 받을 수 없어요. 잠시 뒤 다시 시도해 주세요.' };
    case 'REQUEST_STATE': return { message: '이미 처리된 요청이에요. 목록을 새로 불러와 상태를 확인해 주세요.' };
    case 'REQUEST_NOT_FOUND': return { message: '요청을 찾을 수 없어요. 목록을 새로 불러와 주세요.' };
  }
  return { message: `보내지 못했어요(${e.status}). 쓴 내용은 그대로 있어요. 잠시 뒤 다시 시도해 주세요.` };
}

/** Input kept across a lost session (per article). */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const key = (slug: string) => `rw-wiki-request:${slug}`;
export function keepRequest(s: Store, slug: string, f: RequestForm) { try { s.setItem(key(slug), JSON.stringify(f)); } catch { /* storage blocked */ } }
export function keptRequest(s: Store, slug: string): RequestForm | null {
  try { const v = JSON.parse(s.getItem(key(slug)) ?? 'null'); return v && typeof v.problem === 'string' ? { ...emptyRequest(), ...v } : null; } catch { return null; }
}
export function forgetRequest(s: Store, slug: string) { try { s.removeItem(key(slug)); } catch { /* storage blocked */ } }

/** Short status explanations shown under the tab (design F-6 P2). */
export const STATUS_HELP: [string, string][] = [
  ['접수됨 · 검토 중', '운영자가 아직 결정하지 않았어요. 이때는 취소할 수 있어요.'],
  ['추가 정보 요청', '운영자가 더 알고 싶은 점이 있어요. 한 번 답할 수 있어요.'],
  ['수락 · 일부 수락', '요청을 받아들였고, 문서를 고쳐 공개하는 중이에요(반영 대기). 일부만 받아들인 이유는 운영자 답변에 있어요.'],
  ['반영됨 · 개정판 N', '고친 내용이 공개됐어요. N은 문서의 판 번호로, 문서 맨 아래에서도 볼 수 있어요.'],
  ['반려', '이번에는 반영하지 않아요. 이유는 운영자 답변에 있고, 새 근거가 있으면 다시 요청할 수 있어요.'],
];
