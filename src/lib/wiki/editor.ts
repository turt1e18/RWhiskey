import { ApiResponseError } from '@/api/apiClient';
import type { AdminArticle, AdminRevision, DraftFields, ListItem, SourceInput, StoredFigure, WikiType } from '@/api/wikiAdminApi';
import { figureProblems, PROBLEM_TEXT, WIKI_FIGURES, type FigureFile, type FigureInput } from './figures';
import { WIKI_SLUG } from './format';

/** Everything the editor holds. slug and aliases are saved through their own endpoints (design G-5). */
export interface EditorForm extends DraftFields { slug: string; aliases: string[]; figures: FigureInput[] }

export const emptyForm = (): EditorForm => ({
  slug: '', aliases: [], type: 'TERM', categoryCode: '', titleKo: '', titleEn: '', summary: '', bodyMd: '', seoDescription: '',
  sources: [], related: [], ctaCode: '', ctaText: '', featuredRank: null, reviewedAt: '', figures: [],
});

const figure = (x: StoredFigure): FigureInput => ({
  file: x.file, section: x.section ?? '', alt: x.alt ?? '', caption: x.caption ?? '', credit: x.credit ?? '',
  license: x.license === 'SELF' || x.license === 'CC0' ? x.license : '',
});

const source = (s: Partial<SourceInput>): SourceInput =>
  ({ title: s.title ?? '', publisher: s.publisher ?? '', url: s.url ?? '', kind: s.kind ?? '', checkedAt: s.checkedAt ?? '' });

export const fromArticle = (a: AdminArticle): EditorForm => ({
  slug: a.slug, aliases: [...a.aliases], type: a.type, categoryCode: a.categoryCode, titleKo: a.titleKo, titleEn: a.titleEn ?? '',
  summary: a.summary ?? '', bodyMd: a.bodyMd, seoDescription: a.seoDescription ?? '', sources: a.sources.map(source),
  related: a.related.map((r) => ({ articleId: r.articleId, note: r.note ?? '' })), ctaCode: a.ctaCode ?? '', ctaText: a.ctaText ?? '',
  featuredRank: a.featuredRank ?? null, reviewedAt: a.reviewedAt ?? '', figures: (a.figures ?? []).map(figure),
});

/** A revision's content in the editor's shape (for "보기"); slug and aliases stay those of the current draft. */
export const fromRevision = (r: AdminRevision, current: EditorForm): EditorForm => ({
  ...current, type: r.type, categoryCode: r.categoryCode, titleKo: r.titleKo, titleEn: r.titleEn ?? '', summary: r.summary, bodyMd: r.bodyMd,
  seoDescription: r.seoDescription ?? '', sources: r.sources.map(source), related: r.related.map((x) => ({ articleId: x.articleId, note: x.note ?? '' })),
  ctaCode: r.ctaCode ?? '', ctaText: r.ctaText ?? '', figures: (r.figures ?? []).map(figure),
});

/** Body sent to create/save: trimmed, empty source rows dropped, blank optionals as empty strings (the BE treats them as none). */
export const toDraft = (f: EditorForm, figures = WIKI_FIGURES): DraftFields => ({
  type: f.type, categoryCode: f.categoryCode, titleKo: f.titleKo.trim(), titleEn: f.titleEn.trim(), summary: f.summary.trim(), bodyMd: f.bodyMd,
  seoDescription: f.seoDescription.trim(),
  // An unchosen kind goes as null (the BE takes null, not ""); the public page then shows no kind.
  sources: f.sources.map((s) => ({ ...s, title: s.title.trim(), publisher: s.publisher.trim(), url: s.url.trim(), kind: s.kind || (null as unknown as string) }))
    .filter((s) => s.title || s.publisher || s.url),
  related: f.related.map((r) => ({ articleId: r.articleId, note: r.note.trim() })), ctaCode: f.ctaCode, ctaText: f.ctaCode ? f.ctaText.trim() : '',
  featuredRank: f.featuredRank, reviewedAt: f.reviewedAt,
  ...(figures ? { figures: f.figures.map((x) => ({ ...x, alt: x.alt.trim(), caption: x.caption.trim(), credit: x.credit.trim() })) } : {}),
});

const draftKey = (f: EditorForm) => JSON.stringify(toDraft(f));
export const sameForm = (a: EditorForm, b: EditorForm) => JSON.stringify(a) === JSON.stringify(b);

interface Writer {
  create: (body: DraftFields & { slug: string }) => Promise<AdminArticle>;
  save: (id: number, body: DraftFields & { version: number }) => Promise<AdminArticle>;
  aliases: (id: number, version: number, labels: string[]) => Promise<AdminArticle>;
  slug: (id: number, version: number, slug: string) => Promise<AdminArticle>;
}

/**
 * Saves only what changed, in the order the BE needs: draft fields, then aliases, then slug. Each write bumps the version,
 * so each call takes the version the previous one returned. A failure part-way leaves the earlier writes saved; the caller
 * reloads the article in that case so the form compares against what the server really holds.
 */
export async function persist(api: Writer, saved: { article: AdminArticle; form: EditorForm } | null, f: EditorForm): Promise<AdminArticle> {
  const labels = f.aliases.map((x) => x.trim()).filter(Boolean);
  let a: AdminArticle;
  if (!saved) {
    a = await api.create({ ...toDraft(f), slug: f.slug.trim() });
    if (labels.length) a = await api.aliases(a.id, a.version, labels);
    return a;
  }
  a = saved.article;
  if (draftKey(f) !== draftKey(saved.form)) a = await api.save(a.id, { ...toDraft(f), version: a.version });
  if (JSON.stringify(labels) !== JSON.stringify(saved.form.aliases)) a = await api.aliases(a.id, a.version, labels);
  if (f.slug.trim() !== saved.form.slug) a = await api.slug(a.id, a.version, f.slug.trim());
  return a;
}

/** field: the input id "고치러 가기" focuses (design F-7 공개 전 점검). */
export interface Check { ok: boolean; label: string; field: string }
/** Shown in the publish dialog (design F-7); the BE re-checks summary/body/category/sources (PUBLISH_REQUIREMENTS). */
export function publishChecks(f: EditorForm, publicSlugs: Set<string>, sections: { id: string; label: string }[] = [], files: FigureFile[] | null = null): Check[] {
  const d = toDraft(f);
  const links = [...new Set([...f.bodyMd.matchAll(/\]\(\/wiki\/([^)#\s]+)/g)].map((m) => m[1]))].filter((s) => s !== f.slug && !publicSlugs.has(s));
  return [
    { ok: !!d.titleKo, label: '제목', field: 'wk-title' },
    { ok: !!d.categoryCode, label: '분야', field: 'wk-cat' },
    { ok: WIKI_SLUG.test(f.slug.trim()), label: '주소(슬러그) 형식', field: 'wk-slug' },
    { ok: !!d.summary, label: '요약', field: 'wk-summary' },
    { ok: !!d.bodyMd.trim(), label: '본문', field: 'wk-md' },
    { ok: d.sources.some((s) => s.title), label: `출처 ${d.sources.filter((s) => s.title).length}건`, field: 'wk-sources' },
    { ok: links.length === 0, label: links.length ? `공개되지 않은 문서로 가는 링크 ${links.length}개 (${links.join(', ')})` : '본문 링크 확인', field: 'wk-md' },
    // One line per figure problem, as the design asks: "그림 2: 위치(소제목) 확인 필요" (T-FIG-2).
    ...(WIKI_FIGURES ? figureProblems(f.figures, sections, files).map((p) => ({ ok: false, label: `그림 ${p.index}: ${PROBLEM_TEXT[p.problem]}`, field: p.field })) : []),
  ];
}

/** Gaps that do not block publishing but make a source hard to check (design F-7 출처). Numbers follow the form rows. */
export function sourceWarnings(f: EditorForm): { text: string; n: number; field: string }[] {
  return f.sources.flatMap((s, i) => {
    const gaps = sourceGaps(s);
    if (!s.title.trim() || !gaps) return [];
    const field = !s.url.trim() ? 'url' : !s.checkedAt ? 'date' : 'kind';
    return [{ text: `출처 ${i + 1}에 ${gaps} 없어요`, n: i + 1, field: `wk-src-${i}-${field}` }];
  });
}

/** Empty source fields with their particle, e.g. "주소·종류가" ("" when none): 이/가 follows the last word's final consonant. */
export function sourceGaps(s: SourceInput): string {
  const miss = [!s.url.trim() && '주소', !s.checkedAt && '확인일', !s.kind && '종류'].filter((x): x is string => !!x);
  if (!miss.length) return '';
  const c = miss[miss.length - 1].slice(-1).charCodeAt(0) - 0xac00;
  return `${miss.join('·')}${c >= 0 && c < 11172 && c % 28 ? '이' : '가'}`;
}

/** When GET /api/auth/me itself fails after a CSRF denial: no new cookie, so "press again" would fail again. */
export const CSRF_NOT_REFRESHED = '보안 확인 정보를 새로 받지 못했어요. 입력은 그대로 있어요. 연결을 확인하고 잠시 뒤 다시 눌러 주세요.';

/** The BE's CSRF denial (SecurityBeanConfig, pinned by SecurityBeanConfigAuthTest): the XSRF cookie is gone, not the role. */
export const isCsrfExpired = (e: unknown) =>
  e instanceof ApiResponseError && e.status === 403 && String((e.data as { message?: string })?.message ?? '').startsWith('보안 확인 정보가 만료');

export const slugFromEnglish = (en: string) => en.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Unsaved input kept per article when a save meets an expired session (design F-7 편집 안전장치). */
export const stashKey = (id: number | 'new') => `rw-wiki-admin-input:${id}`;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function stash(store: Store, id: number | 'new', f: EditorForm) {
  try { store.setItem(stashKey(id), JSON.stringify(f)); return true; } catch { return false; }
}
export function unstash(store: Store, id: number | 'new'): EditorForm | null {
  try {
    const raw = store.getItem(stashKey(id));
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' && typeof v.bodyMd === 'string' && Array.isArray(v.sources) ? { ...emptyForm(), ...v } : null;
  } catch { return null; }
}
export const dropStash = (store: Store, id: number | 'new') => { try { store.removeItem(stashKey(id)); } catch { /* storage blocked */ } };

const FIELD: Record<string, string> = {
  slug: '주소(슬러그)', titleKo: '제목(한)', titleEn: '제목(영)', summary: '요약', bodyMd: '본문', seoDescription: '검색 설명', sources: '출처',
  related: '관련 문서', ctaCode: '이어서 해 보기', ctaText: '이어서 해 보기 문구', categoryCode: '분야', type: '유형', reviewedAt: '최종 검토일',
  featuredRank: '처음이라면 순서', labels: '별칭', figures: '그림', reason: '사유', publicReply: '답변', internalNote: '내부 메모', decision: '결정',
};
const MD: Record<string, string> = { HTML_TAG: 'HTML 태그', IMAGE: '이미지', LINK_SCHEME: 'http(s)·/wiki/·# 외의 링크', TOO_LONG: '너무 긴 본문' };

/** BE error → one Korean sentence for the operator. 401 is handled by the caller (input is stashed first). */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiResponseError)) return '연결이 불안정해 처리하지 못했어요. 입력은 그대로 있어요. 다시 시도해 주세요.';
  const d = (e.data ?? {}) as { code?: string; field?: string; detail?: string; missing?: string[]; article?: { titleKo?: string };
    index?: number; figures?: { index: number; problem: string }[] };
  const field = d.field ? FIELD[d.field] ?? d.field : '';
  switch (d.code) {
    case 'INVALID_ARTICLE': case 'INVALID_REQUEST': return `${field || '입력'} 값을 확인해 주세요.`;
    case 'MARKDOWN_NOT_ALLOWED': return `본문에 쓸 수 없는 것이 있어요: ${MD[d.detail ?? ''] ?? '허용하지 않는 문법'}.`;
    case 'WIKI_ALIAS_TAKEN': return `‘${d.article?.titleKo ?? '다른'}’ 문서가 이미 쓰는 제목·별칭·주소예요.`;
    case 'WIKI_CONFLICT': return '다른 문서가 이미 쓰는 주소예요.';
    case 'WIKI_CHANGED': case 'REQUEST_CHANGED': return '다른 곳에서 먼저 저장했어요.';
    case 'WIKI_STATE': return '지금 상태에서는 할 수 없는 일이에요. 화면을 새로 불러와 상태를 확인해 주세요.';
    case 'REQUEST_STATE': return '이미 결정한 요청이라 바꿀 수 없어요.';
    case 'PUBLISH_REQUIREMENTS':
      // Figure problems read like the publish checklist lines ("그림 2: …"), not as things to fill in.
      if (d.figures?.length) return `공개하려면 고쳐야 해요: ${[...(d.missing ?? []).map((m) => FIELD[m] ?? m),
        ...d.figures.map((x) => `그림 ${x.index}: ${PROBLEM_TEXT[x.problem] ?? x.problem}`)].join(' / ')}.`;
      return `공개하려면 채워야 해요: ${(d.missing ?? []).map((m) => FIELD[m] ?? m).join(', ')}.`;
    case 'FIGURE_NOT_ALLOWED': return d.index && d.index > 20 ? '그림은 최대 20장이에요.'
      : `${d.index ? `그림 ${d.index}의 파일은 ` : '고른 그림 파일 중 하나는 '}쓸 수 없어요. 배포된 그림 목록에 있는 파일만 고를 수 있어요.`;
    case 'FIGURE_LIST_UNAVAILABLE': return '서버에서 그림 목록을 확인하지 못해 저장하지 못했어요. 입력은 그대로 있어요. 잠시 뒤 저장을 다시 눌러 주세요.';
    case 'REPLY_REQUIRED': return '이 결정에는 사용자에게 보일 답변이 필요해요.';
    case 'INVALID_REQUEST_LINK': return '반영할 수 없는 요청이 섞였어요. 수락한 이 문서의 요청만 고를 수 있어요.';
    case 'WIKI_NOT_FOUND': case 'REQUEST_NOT_FOUND': return '찾을 수 없어요. 이미 지워졌을 수 있어요.';
    case 'WIKI_DISABLED': return '위키가 꺼져 있어요(WIKI_ENABLED).';
    case 'DATA_SOURCE_UNAVAILABLE': return '서버가 바빠요. 입력은 그대로 있어요. 잠시 뒤 다시 시도해 주세요.';
  }
  if (isCsrfExpired(e)) return '보안 확인 정보가 만료돼 새로 받았어요. 입력은 그대로 있어요. 같은 버튼을 다시 눌러 주세요.';
  if (e.status === 401) return '로그인이 끝나 처리하지 못했어요. 입력은 그대로 있어요.';
  return e.status === 403 ? '운영자 권한이 없어요.' : `처리하지 못했어요(${e.status}). 입력은 그대로 있어요.`;
}

export const TYPE_OPTIONS: [WikiType, string][] = [['TERM', '용어'], ['GUIDE', '가이드'], ['COMPARISON', '비교']];
export const SOURCE_KIND_OPTIONS: [string, string][] = [['LAW', '법령'], ['ASSOCIATION', '협회'], ['PRODUCER', '생산자'], ['ACADEMIC', '학술'], ['MEDIA', '언론']];
export const CTA_OPTIONS: [string, string][] = [['', '없음'], ['WHISKY_RECOMMEND', '위스키 추천'], ['COCKTAIL_RECOMMEND', '칵테일 추천'], ['TASTING_NOTE', '테이스팅 노트']];

export const STATUS_LABEL = (a: Pick<ListItem, 'status' | 'hasUnpublishedChanges'>) =>
  a.status === 'DRAFT' ? '초안' : a.status === 'ARCHIVED' ? '보관' : a.hasUnpublishedChanges ? '공개 · 변경 있음' : '공개';
