import type { ListItem, RelatedInput, SourceInput, WikiType } from '@/api/wikiAdminApi';
import { CTA_OPTIONS, SOURCE_KIND_OPTIONS, TYPE_OPTIONS, type EditorForm } from './editor';
import { WIKI_SLUG } from './format';

/**
 * "마크다운 파일 불러오기" (stage 1): one .md file fills the editor; nothing is saved here.
 * The front matter is read by a small parser for the shapes the template uses, not full YAML (no new dependency):
 *   key: value · key: [a, b] · key: + "- item" rows · key: + "- k: v" rows with indented "k: v" lines.
 */
export const IMPORT_MAX_BYTES = 200_000;

type Row = string | Record<string, string>;
type Val = string | Row[];

const unquote = (v: string) => v.replace(/^(["'])(.*)\1$/, '$2');

/** Drops a " # comment" outside quotes; a URL fragment ("…/#a") has no space before # and stays. */
function stripComment(line: string) {
  let q = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c;
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

// shortcut: "[a, b]" splits on every comma, so a quoted item with a comma breaks; use "- item" rows for those.
const inlineList = (v: string) => v.slice(1, -1).split(',').map((x) => unquote(x.trim())).filter(Boolean);

export function splitFrontMatter(text: string): { meta: Record<string, Val>; body: string; problems: string[] } {
  // An AI answer often wraps the whole file in a ``` fence; unwrap it so the front matter is read.
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/^\s*```[\w-]*[ \t]*\n(---[\s\S]*?)\n```\s*$/, '$1');
  const meta: Record<string, Val> = {};
  const problems: string[] = [];
  if (!/^---[ \t]*\n/.test(src)) return { meta, body: src, problems };
  const m = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(src);
  if (!m) return { meta, body: src, problems: ['머리말을 닫는 --- 줄이 없어서 파일 전체를 본문으로 넣었어요.'] };
  let key = '';
  let item: Record<string, string> | null = null;
  for (const raw of m[1].split('\n')) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim()) continue;
    const top = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (top) {
      key = top[1]; item = null;
      const v = (top[2] ?? '').trim();
      meta[key] = v === '' ? [] : v.startsWith('[') && v.endsWith(']') ? inlineList(v) : unquote(v);
      continue;
    }
    const li = /^\s+-\s+(.*)$/.exec(line) ?? /^\s*-\s+(.*)$/.exec(line);
    const list = key ? meta[key] : undefined;
    if (li && Array.isArray(list)) {
      const kv = /^([A-Za-z][\w-]*):\s+(.*)$/.exec(li[1]);
      if (kv) { item = { [kv[1]]: unquote(kv[2].trim()) }; list.push(item); } else { item = null; list.push(unquote(li[1].trim())); }
      continue;
    }
    const sub = /^\s+([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (sub && item) { item[sub[1]] = unquote((sub[2] ?? '').trim()); continue; }
    problems.push(`머리말에서 읽지 못한 줄: ${raw.trim().slice(0, 40)}`);
  }
  return { meta, body: src.slice(m[0].length), problems };
}

const KNOWN = ['slug', 'type', 'category', 'titleKo', 'titleEn', 'aliases', 'summary', 'seoDescription', 'related', 'cta', 'ctaText', 'reviewedAt', 'sources'];
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const pick = (opts: [string, string][], v: string) => opts.find(([code, label]) => code && (code === v.toUpperCase() || label === v))?.[0];

export interface ImportContext { items: ListItem[]; categories: { code: string; name: string }[]; selfId: number | null; isNew: boolean }
/** field: the editor input id "고치러 가기" focuses; none when there is no input to fix (unknown keys, unread lines). */
export interface ImportWarning { text: string; field?: string }
export interface ImportResult { form: EditorForm; filled: string[]; warnings: ImportWarning[] }

const FIELD: Record<string, string> = {
  slug: 'wk-slug', type: 'wk-type', category: 'wk-cat', titleKo: 'wk-title', titleEn: 'wk-title-en', aliases: 'wk-alias', summary: 'wk-summary',
  seoDescription: 'wk-seo', related: 'wk-rel-find', cta: 'wk-cta', ctaText: 'wk-cta-text', reviewedAt: 'wk-reviewed', sources: 'wk-sources',
};
const RELATED_MAX = 8;
const KIND_LIST = SOURCE_KIND_OPTIONS.filter(([c]) => c).map(([c, l]) => `${c}(${l})`).join('·');

/** Applies a file to the current form: only what the file holds changes; every skipped or changed value is explained. */
export function applyImport(current: EditorForm, text: string, ctx: ImportContext): ImportResult {
  const { meta, body, problems } = splitFrontMatter(text);
  const f: EditorForm = { ...current };
  const filled: string[] = [];
  const warnings: ImportWarning[] = problems.map((p) => ({ text: p }));
  const warn = (t: string, field?: string) => warnings.push(field ? { text: t, field } : { text: t });
  const unknown = Object.keys(meta).filter((k) => !KNOWN.includes(k));
  if (unknown.length) warn(`읽지 않은 항목: ${unknown.join(', ')} — 이 위키에 없는 항목이라 읽지 않았어요. 오타라면 고쳐서 다시 불러오세요. 쓸 수 있는 항목은 ‘파일 형식 보기’에 있어요.`);

  const str = (k: string, label: string): string | undefined => {
    const v = meta[k];
    if (v === undefined) return undefined;
    if (typeof v !== 'string') { warn(`${label}: 한 줄 값이어야 해서 비워 두었어요.`, FIELD[k]); return undefined; }
    return v.trim();
  };
  const list = (k: string, label: string): Row[] | undefined => {
    const v = meta[k];
    if (v === undefined) return undefined;
    if (typeof v === 'string') return v.split(',').map((x) => x.trim()).filter(Boolean);
    if (!v.length) warn(`${label}: 값이 없어요.`, FIELD[k]);
    return v;
  };
  const cut = (v: string, max: number, label: string, field: string) => {
    if (v.length <= max) return v;
    warn(`${label}: ${max}자를 넘어 뒷부분을 잘랐어요.`, field);
    return v.slice(0, max);
  };
  const text1 = (k: 'titleKo' | 'titleEn' | 'summary' | 'seoDescription' | 'ctaText', label: string, max: number) => {
    const v = str(k, label);
    if (v === undefined) return;
    f[k] = cut(v, max, label, FIELD[k]);
    filled.push(label);
  };

  const slug = str('slug', '주소');
  if (slug !== undefined) {
    if (!ctx.isNew) {
      if (slug !== current.slug) warn(`주소(슬러그)는 바꾸지 않았어요(파일: ${slug}). 바꾸려면 ‘공개 설정’에서 고치세요.`, FIELD.slug);
    } else if (!WIKI_SLUG.test(slug) || slug.length > 80) {
      f.slug = ''; warn(`주소(슬러그) '${slug}': 영문 소문자·숫자와 - 만 쓸 수 있어서 비워 두었어요. ‘공개 설정’에서 채워 주세요.`, FIELD.slug);
    } else if (ctx.items.some((x) => x.slug === slug)) {
      f.slug = ''; warn(`주소(슬러그) '${slug}'는 이미 있는 문서예요. ‘공개 설정’에서 다른 주소를 쓰거나, 그 문서의 편집기에서 불러오세요.`, FIELD.slug);
    } else { f.slug = slug; filled.push('주소(슬러그)'); }
  }

  const type = str('type', '유형');
  if (type !== undefined) {
    const t = pick(TYPE_OPTIONS, type) as WikiType | undefined;
    if (t) { f.type = t; filled.push('유형'); } else warn(`유형 '${type}'을 알 수 없어서 그대로 두었어요. TERM(용어)·GUIDE(가이드)·COMPARISON(비교) 중 하나로 쓰거나 ‘공개 설정’에서 고르세요.`, FIELD.type);
  }
  const cat = str('category', '분야');
  if (cat !== undefined) {
    const c = ctx.categories.find((x) => x.code === cat || x.name === cat);
    if (c) { f.categoryCode = c.code; filled.push('분야'); } else {
      f.categoryCode = '';
      warn(`분야 '${cat}'를 찾지 못해서 비워 두었어요. ‘공개 설정’에서 고르거나 이 중 하나로 쓰세요: ${ctx.categories.map((x) => `${x.code}(${x.name})`).join(', ')}`, FIELD.category);
    }
  }

  text1('titleKo', '제목(한)', 100);
  text1('titleEn', '제목(영)', 120);
  text1('summary', '요약', 300);
  text1('seoDescription', '검색 설명', 160);

  const aliases = list('aliases', '별칭');
  if (aliases) {
    const labels = [...new Set(aliases.filter((x): x is string => typeof x === 'string').map((x) => cut(x.trim(), 100, '별칭', FIELD.aliases)).filter(Boolean))];
    f.aliases = labels;
    if (labels.length) filled.push(`별칭 ${labels.length}개`);
  }

  const reviewed = str('reviewedAt', '최종 검토일');
  if (reviewed !== undefined) {
    if (isDay(reviewed)) { f.reviewedAt = reviewed; filled.push('최종 검토일'); } else warn(`최종 검토일 '${reviewed}': 2026-12-08 같은 날짜가 아니라서 그대로 두었어요.`, FIELD.reviewedAt);
  }

  const cta = str('cta', '이어서 해 보기 카드');
  if (cta !== undefined) {
    const c = pick(CTA_OPTIONS, cta);
    if (c) { f.ctaCode = c; filled.push('이어서 해 보기 카드'); } else warn(`이어서 해 보기 카드 '${cta}'를 알 수 없어서 그대로 두었어요. WHISKY_RECOMMEND·COCKTAIL_RECOMMEND·TASTING_NOTE 중 하나로 쓰세요.`, FIELD.cta);
  }
  text1('ctaText', '안내 문구', 120);

  const related = list('related', '관련 문서');
  if (related) {
    const out: RelatedInput[] = [];
    const over: string[] = [];
    for (const r of related) {
      if (typeof r !== 'string') { warn('관련 문서: 주소만 적어 주세요.', FIELD.related); continue; }
      const x = ctx.items.find((i) => i.slug === r);
      if (!x) warn(`관련 문서 '${r}': 없는 문서라 빼 두었어요. 주소 철자를 확인하거나 그 문서를 먼저 만드세요.`, FIELD.related);
      else if (x.id === ctx.selfId) warn(`관련 문서 '${r}': 이 문서 자신이라 뺐어요.`);
      else if (x.status === 'ARCHIVED') warn(`관련 문서 '${r}': 보관된 문서라 뺐어요.`);
      else if (out.some((o) => o.articleId === x.id)) continue;
      else if (out.length >= RELATED_MAX) over.push(r);
      else {
        out.push({ articleId: x.id, note: '' });
        if (x.status !== 'PUBLISHED') warn(`관련 문서 '${r}': 아직 초안이라 공개 화면에는 그 문서를 공개한 뒤에 보여요.`);
      }
    }
    if (over.length) warn(`관련 문서는 ${RELATED_MAX}건까지라 ${over.join(', ')}는 넣지 않았어요. 바꿔 넣으려면 관련 문서에서 하나를 빼고 추가하세요.`, FIELD.related);
    f.related = out;
    if (out.length) filled.push(`관련 문서 ${out.length}건 (${out.map((o) => ctx.items.find((i) => i.id === o.articleId)!.titleKo).join(', ')})`);
  }

  const sources = list('sources', '출처');
  if (sources) {
    const out: SourceInput[] = [];
    sources.forEach((s, i) => {
      // Numbered as the editor shows them, so "출처 2" here is "출처 2" there even when a file row was dropped.
      const at = out.length;
      const n = `출처 ${at + 1}`;
      const id = (part: string) => `wk-src-${at}-${part}`;
      if (typeof s === 'string') { warn(`파일의 출처 ${i + 1}번째 항목: title·publisher·url 같은 항목으로 적어야 해서 뺐어요.`, FIELD.sources); return; }
      const extra = Object.keys(s).filter((k) => !['title', 'publisher', 'kind', 'url', 'checkedAt'].includes(k));
      if (extra.length) warn(`${n}: 읽지 않은 항목 ${extra.join(', ')}`);
      // Never guess a kind: "법령" on a blog would overstate the source, so an unknown kind stays unchosen.
      let kind = '';
      if (s.kind) {
        const k = pick(SOURCE_KIND_OPTIONS, s.kind);
        if (k) kind = k; else warn(`${n}: 종류 '${s.kind}'를 알 수 없어서 비워 두었어요. ${KIND_LIST} 중 하나로 쓰거나 ${n}의 ‘종류’에서 고르세요.`, id('kind'));
      } else warn(`${n}: 종류가 없어요. ${n}의 ‘종류’에서 고르세요.`, id('kind'));
      let url = (s.url ?? '').trim();
      if (url && !/^https?:\/\/\S+$/i.test(url)) { warn(`${n}: 주소가 http(s)로 시작하지 않아 비워 두었어요.`, id('url')); url = ''; }
      let checkedAt = (s.checkedAt ?? '').trim();
      if (checkedAt && !isDay(checkedAt)) { warn(`${n}: 확인일 '${checkedAt}'이 날짜가 아니라서 비워 두었어요.`, id('date')); checkedAt = ''; }
      out.push({ title: cut((s.title ?? '').trim(), 200, `${n} 제목`, id('title')), publisher: cut((s.publisher ?? '').trim(), 100, `${n} 발행처`, id('publisher')), url: cut(url, 500, `${n} 주소`, id('url')), kind, checkedAt });
    });
    f.sources = out;
    if (out.length) filled.push(`출처 ${out.length}건`);
  }

  let md = body.replace(/^\s*\n/, '').replace(/\s+$/, '');
  if (meta.titleKo === undefined) {
    const h = /^#[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/.exec(md);
    if (h) { f.titleKo = cut(h[1], 100, '제목(한)', FIELD.titleKo); filled.push('제목(한) (본문 첫 줄 # 제목)'); md = md.slice(h[0].length).replace(/^\s*\n/, ''); }
  }
  if (md) {
    f.bodyMd = cut(md, 60_000, '본문', 'wk-md');
    filled.push('본문');
    const pics = md.match(/!\[[^\]]*\]\([^)]*\)/g)?.length ?? 0;
    if (pics) warn(`본문의 그림 ${pics}개는 올라가지 않아요. 본문에서 그림 줄을 지우고, 그림은 ‘그림’ 칸에서 따로 넣어 주세요.`, 'wk-md');
  }
  if (!filled.length) warn('채울 내용을 찾지 못했어요. 예시 형식을 확인해 주세요.');
  return { form: f, filled, warnings };
}

/** Shown under "파일 형식 보기"; the same shape the parser reads. */
export const IMPORT_TEMPLATE = `---
# 필수: titleKo, slug(새 문서). 공개하려면 summary·category·sources 1건 이상.
slug: sherry-cask          # 새 문서만: 영문 소문자·숫자·-
type: TERM                 # TERM 용어 · GUIDE 가이드 · COMPARISON 비교
category: cask             # 분야 코드나 이름
titleKo: 셰리 캐스크
titleEn: Sherry Cask
aliases: [셰리통, 셰리 오크]
summary: 한두 문장 요약
seoDescription: 검색 결과에 보일 설명(선택)
related: [maturation-cask, cask-finishing]   # 관련 문서 주소
cta: WHISKY_RECOMMEND      # 이어서 해 보기 카드: WHISKY_RECOMMEND · COCKTAIL_RECOMMEND · TASTING_NOTE · 없으면 이 줄을 지움
ctaText: 셰리 캐스크 위스키를 추천받아 보세요
reviewedAt: 2026-12-08
sources:
  - title: 출처 제목
    publisher: 발행처
    kind: ASSOCIATION      # LAW · ASSOCIATION · PRODUCER · ACADEMIC · MEDIA
    url: https://example.org/
    checkedAt: 2026-12-08
---

## 정의

본문은 편집기와 같은 마크다운으로 써요.[^1]

[^1]: 각주. 본문의 [^1] 자리에 번호가 붙어요. 출처 목록(sources)은 문서 끝 ‘참고 자료’로 따로 나와요.
`;

// shortcut: a value with both quote kinds and " #" loses its tail, and line breaks become spaces; titles and summaries rarely have either.
const q = (v: string) => {
  const s = v.replace(/\s*\r?\n\s*/g, ' ').trim();
  if (s && !/#|^["'[]|^[A-Za-z][\w-]*:/.test(s)) return s;
  return s.includes('"') ? `'${s}'` : `"${s}"`;
};

/**
 * "마크다운으로 내려받기": the form in the same shape applyImport reads, so a downloaded file imports back unchanged.
 * Not in the format (left out): figures, related-doc notes, featured order.
 */
export function toImportMd(f: EditorForm, items: ListItem[]): string {
  const out = ['---'];
  const line = (k: string, v: string) => out.push(`${k}: ${q(v)}`);
  const rows = (k: string, list: string[]) => { if (list.length) out.push(`${k}:`, ...list.map((x) => `  - ${q(x)}`)); };
  if (f.slug.trim()) line('slug', f.slug.trim());
  out.push(`type: ${f.type}`);
  if (f.categoryCode) out.push(`category: ${f.categoryCode}`);
  line('titleKo', f.titleKo); // always written: without it a body starting with "# x" would become the title
  if (f.titleEn.trim()) line('titleEn', f.titleEn);
  rows('aliases', f.aliases);
  if (f.summary.trim()) line('summary', f.summary);
  if (f.seoDescription.trim()) line('seoDescription', f.seoDescription);
  rows('related', f.related.map((r) => items.find((i) => i.id === r.articleId)?.slug).filter((x): x is string => !!x));
  if (f.ctaCode) { out.push(`cta: ${f.ctaCode}`); if (f.ctaText.trim()) line('ctaText', f.ctaText); }
  if (f.reviewedAt) out.push(`reviewedAt: ${f.reviewedAt}`);
  const sources = f.sources.filter((s) => s.title.trim() || s.publisher.trim() || s.url.trim());
  if (sources.length) {
    out.push('sources:');
    for (const s of sources) {
      out.push(`  - title: ${q(s.title)}`);
      if (s.publisher.trim()) out.push(`    publisher: ${q(s.publisher)}`);
      if (s.kind) out.push(`    kind: ${s.kind}`);
      if (s.url.trim()) out.push(`    url: ${q(s.url)}`);
      if (s.checkedAt) out.push(`    checkedAt: ${s.checkedAt}`);
    }
  }
  out.push('---', '', f.bodyMd.replace(/\s+$/, ''), '');
  return out.join('\n');
}

/** "AI에게 줄 안내문 복사": asks for this exact shape; checking and saving stay with the operator. */
export const importAiPrompt = (categories: { code: string; name: string }[]) => `아래 형식의 마크다운 파일 하나로 위스키 위키 문서 초안을 써 주세요.

- 주제: (여기에 주제를 적어 주세요)
- 답은 이 파일 내용만 주세요. 맨 첫 줄은 ---로 시작하고, 앞뒤 설명이나 코드 블록 표시(\`\`\`)는 넣지 마세요.
- 맨 위 --- 사이의 항목 이름은 예시와 똑같이 쓰고, 모르는 항목은 그 줄을 지워 주세요.
- 예시 값(sherry-cask, 셰리 캐스크, example.org 등)은 그대로 쓰지 마세요. reviewedAt·checkedAt·related·cta·ctaText 줄은 지워 주세요(사람이 확인한 뒤 채워요).
- 출처: 인터넷 검색으로 직접 열어 본 페이지만 sources에 적고, url은 그 페이지 주소를 그대로 적어 주세요. 직접 열어 보지 못했다면 sources와 출처 각주를 모두 지우고 본문 맨 위에 "출처 확인 필요"라고 적어 주세요. 출처를 지어내지 마세요.
- category는 다음 코드 중 하나: ${categories.map((c) => `${c.code}(${c.name})`).join(', ') || '(목록 없음 — 그 줄을 지워 주세요)'}
- 본문은 ## 소제목으로 나누고, 그림·HTML은 쓰지 마세요. 각주는 문장 끝 [^1]과 맨 아래 [^1]: 설명 형식으로 써 주세요.
- 숫자·연도·법 규정처럼 틀리기 쉬운 내용은 본문에 출처 각주를 달아 주세요.

형식:
${IMPORT_TEMPLATE}`;
