import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import './wiki-prototype.css';

// Design prototype for docs/work/WIKI_DESIGN_20261205 (revised after WIKI_REVIEW_20261206: option B P1 + P2).
// Static sample data only: no API, DB, login or Markdown library.

type Category = { code: string; name: string; count: number; desc: string };
type Summary = { slug: string; titleKo: string; titleEn?: string; type: 'TERM' | 'GUIDE' | 'COMPARISON'; category: string; summary: string; aliases?: string[] };

export const CATEGORIES: Category[] = [
  { code: 'basics', name: '위스키 기초', count: 8, desc: '싱글 몰트, 블렌디드, 숙성 연수 표기처럼 라벨에서 먼저 만나는 말.' },
  { code: 'production', name: '생산·증류', count: 3, desc: '원료, 몰팅, 발효, 증류, 병입까지 만드는 과정.' },
  { code: 'cask', name: '캐스크·숙성', count: 4, desc: '오크통의 종류와 숙성, 피니싱.' },
  { code: 'styles', name: '스타일·지역', count: 5, desc: '스카치 지역, 버번, 아이리시, 재패니즈 등.' },
  { code: 'tasting', name: '테이스팅', count: 3, desc: '향과 맛을 말하는 방법, 피트와 스모키, 마시는 법.' },
  { code: 'spirits', name: '다른 증류주', count: 2, desc: '진, 럼, 보드카, 브랜디, 테킬라.' },
  { code: 'cocktail', name: '칵테일 지식', count: 1, desc: '셰이크, 스터, 빌드 같은 기본 기법과 도구.' },
];
const categoryName = (code: string) => CATEGORIES.find((c) => c.code === code)?.name ?? code;
const TYPE_LABEL = { TERM: '용어', GUIDE: '가이드', COMPARISON: '비교' } as const;

export const ARTICLES: Summary[] = [
  { slug: 'single-malt', titleKo: '싱글 몰트 위스키', titleEn: 'Single Malt Whisky', type: 'TERM', category: 'basics', summary: '한 증류소에서 맥아 보리만으로 만든 위스키. 스카치에서는 법으로 증류 방식과 숙성 조건까지 정해져 있다.', aliases: ['싱글몰트', 'single malt', '싱몰'] },
  { slug: 'blended-whisky', titleKo: '블렌디드 위스키', titleEn: 'Blended Whisky', type: 'TERM', category: 'basics', summary: '몰트 위스키와 그레인 위스키를 섞어 만든 위스키.', aliases: ['블렌디드'] },
  { slug: 'single-malt-vs-blended', titleKo: '싱글 몰트 vs 블렌디드', type: 'COMPARISON', category: 'basics', summary: '원료, 증류소 수, 맛의 방향을 표로 비교한다.' },
  { slug: 'what-is-whisky', titleKo: '위스키는 무엇인가', type: 'GUIDE', category: 'basics', summary: '나라마다 다른 위스키의 법적 정의를 한 번에 정리한다.' },
  { slug: 'sherry-cask', titleKo: '셰리 캐스크', titleEn: 'Sherry Cask', type: 'TERM', category: 'cask', summary: '셰리 와인을 담았던 오크통. 말린 과일·견과류 같은 향으로 표현되곤 한다.', aliases: ['셰리 오크', 'sherry oak'] },
  { slug: 'peat', titleKo: '피트와 스모키', titleEn: 'Peat', type: 'TERM', category: 'tasting', summary: '맥아를 말릴 때 피트를 태워 생기는 연기 향. 라벨에 "피티드"로 적힌다.', aliases: ['피트', '피티드', 'peated', '스모키'] },
  { slug: 'scotch-regions', titleKo: '스카치 위스키 지역', type: 'GUIDE', category: 'styles', summary: '법령이 보호하는 지역 이름과 지역별로 흔히 말하는 특징.' },
  { slug: 'gin', titleKo: '진', titleEn: 'Gin', type: 'TERM', category: 'spirits', summary: '주니퍼 베리 향이 중심인 증류주.' },
  { slug: 'shake-stir-build', titleKo: '셰이크·스터·빌드', type: 'COMPARISON', category: 'cocktail', summary: '칵테일을 섞는 세 가지 기본 방법과 언제 쓰는지.' },
  { slug: 'reading-labels', titleKo: '위스키 라벨 읽는 법', type: 'GUIDE', category: 'basics', summary: '종류·숙성 연수·도수·캐스크 표기가 라벨 어디에 무슨 뜻으로 적히는지.', aliases: ['라벨', '레이블'] },
  { slug: 'how-to-read', titleKo: '이 위키를 읽는 법', type: 'GUIDE', category: 'basics', summary: '출처 번호, 최종 검토일, 개정판, 수정 요청이 무엇인지 안내한다.', aliases: ['이용 안내', '도움말'] },
];
const article = (slug: string) => ARTICLES.find((a) => a.slug === slug)!;
const PUBLIC_SLUGS = new Set(ARTICLES.map((a) => a.slug));

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\-·'’.&]/g, '');
const SERVICE_NOTE = '이 위키는 위스키·칵테일 추천 서비스 ‘데일리 바텐더’가 출처를 확인해 정리합니다.';

/* ── Shared pieces ─────────────────────────────────────── */
// search=false on pages that already have their own search box (home, search results).
function WikiHeader({ query = '', search = true }: { query?: string; search?: boolean }) {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-[#1a110d]/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-4 md:h-16 md:px-6">
        <a href="#" className="font-serif text-white/90 whitespace-nowrap"><span className="text-[#c9a46a]">데일리 바텐더</span> <span className="text-white/60">위키</span></a>
        {search && (
          <form role="search" className="ml-auto hidden flex-1 justify-end md:flex" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="wk-head-q" className="sr-only">위키 검색</label>
            <input id="wk-head-q" defaultValue={query} placeholder="용어 검색" className="w-full max-w-xs rounded border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white placeholder:text-white/40" />
          </form>
        )}
        <nav aria-label="서비스" className="ml-auto flex items-center gap-4 text-sm text-white/70 md:ml-4">
          {search && <a href="#" className="min-h-11 flex items-center hover:text-white md:hidden">검색</a>}
          <a href="#" className="min-h-11 flex items-center hover:text-white">위스키 추천</a>
          <a href="#" className="min-h-11 flex items-center hover:text-white">칵테일</a>
        </nav>
      </div>
    </header>
  );
}

function Paper({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`wk-paper ${className}`}>
      <div className="wk-paper-edge" aria-hidden="true" />
      {children}
      <div className="wk-paper-edge" aria-hidden="true" />
    </div>
  );
}

// Native <dialog> + showModal(): Esc closes, focus moves inside and returns to the opener on close.
function Dialog({ open, onClose, labelledBy, children }: { open: boolean; onClose: () => void; labelledBy: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); d.querySelector<HTMLElement>("[data-autofocus]")?.focus(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={labelledBy} onClose={onClose} className="wk-paper wk-dialog w-[min(30rem,calc(100%-2rem))] p-6">
      {open && children}
    </dialog>
  );
}

function CategoryChips({ current }: { current?: string }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {CATEGORIES.map((c) => <li key={c.code}><a href="#" aria-current={c.code === current ? 'page' : undefined} className="wk-chip min-h-11">{c.name}</a></li>)}
    </ul>
  );
}

function ArticleRow({ a, hit }: { a: Summary; hit?: string }) {
  return (
    <li className="border-b border-[#3e2a1e]/15 py-4 last:border-0">
      <a href="#" className="group block">
        <span className="wk-serif text-lg font-bold text-[#3e2a1e] group-hover:underline">{a.titleKo}</span>
        {a.titleEn && <span className="ml-2 text-sm text-[#5c4a39]">{a.titleEn}</span>}
        <span className="ml-2 text-xs text-[#5c4a39]">· {categoryName(a.category)} · {TYPE_LABEL[a.type]}</span>
        <p className="mt-1 text-[15px] leading-relaxed text-[#2c2c2c]">{a.summary}</p>
        {hit && <p className="mt-1 text-xs text-[#7a4a1d]">{hit}</p>}
      </a>
    </li>
  );
}

const TextLink = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <a href="#" className={`inline-flex min-h-6 min-w-6 items-center text-[#7a4a1d] underline underline-offset-4 ${className}`}>{children}</a>
);

/* ── Wiki home ─────────────────────────────────────────── */
export function WikiHome() {
  // Concept order: what whisky is → the two main kinds → their comparison → reading a label.
  const beginner = ['what-is-whisky', 'single-malt', 'blended-whisky', 'single-malt-vs-blended', 'reading-labels'].map(article);
  return (
    <div className="wk-wood">
      <WikiHeader search={false} />
      <main className="mx-auto max-w-[960px] px-4 py-8 md:px-6 md:py-12">
        <Paper>
          <section className="px-5 py-8 sm:px-10 sm:py-10">
            <h1 className="wk-serif text-2xl font-bold text-[#3e2a1e] sm:text-3xl">위스키·칵테일 위키</h1>
            <p className="mt-2 text-[15px] text-[#4a3a2e]">위스키와 칵테일 용어를 출처와 함께 정리했습니다. 처음이라면 <TextLink>이 위키를 읽는 법</TextLink>부터 보세요.</p>
            <form role="search" className="mt-5 flex gap-2" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="wk-home-q" className="sr-only">위키 검색</label>
              <input id="wk-home-q" className="wk-field" placeholder="싱글몰트, 피트, 셰리 캐스크…" />
              <button className="min-h-11 shrink-0 rounded bg-[#2d2017] px-5 text-sm font-semibold text-[#f4f1ea]">찾기</button>
            </form>
          </section>
          <section aria-labelledby="wk-beginner" className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 sm:px-10">
            <h2 id="wk-beginner" className="wk-serif text-lg font-bold text-[#3e2a1e]">처음이라면</h2>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2">
              {beginner.map((a, i) => (
                <li key={a.slug}><a href="#" className="flex min-h-11 items-start gap-3 rounded border border-[#3e2a1e]/15 bg-white/50 p-3 hover:bg-white">
                  <span className="wk-serif w-4 shrink-0 text-xl leading-none text-[#9b8b7e]">{i + 1}</span>
                  <span><span className="font-semibold text-[#3e2a1e]">{a.titleKo}</span><span className="mt-0.5 line-clamp-2 block text-[13px] text-[#5c4a39]">{a.summary}</span></span>
                </a></li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="wk-cats" className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 sm:px-10">
            <h2 id="wk-cats" className="wk-serif text-lg font-bold text-[#3e2a1e]">분야별로 보기</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((c) => (
                <li key={c.code}><a href="#" className="flex min-h-11 items-center gap-1.5 rounded px-3 py-2 text-[15px] text-[#3e2a1e] hover:bg-[#3e2a1e]/5"><span>{c.name}</span><span className="text-xs text-[#5c4a39]">· {c.count}</span></a></li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="wk-recent" className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 sm:px-10">
            <h2 id="wk-recent" className="wk-serif text-lg font-bold text-[#3e2a1e]">최근 공개</h2>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
              {ARTICLES.slice(4, 9).map((a) => <li key={a.slug}><TextLink>{a.titleKo}</TextLink></li>)}
            </ul>
          </section>
          <p className="border-t border-dashed border-[#3e2a1e]/30 px-5 py-6 text-sm text-[#5c4a39] sm:px-10">{SERVICE_NOTE} <TextLink>추천 받아 보기 →</TextLink></p>
        </Paper>
      </main>
    </div>
  );
}

/* ── Article: document (shared by the public page and the admin preview) ── */
const TOC = [
  { id: '자세히', label: '자세히' },
  { id: '법적-정의', label: '법적 정의' },
  { id: '실제로는', label: '실제로는' },
  { id: '헷갈리는-개념', label: '헷갈리는 개념' },
];
const TOC_IDS = TOC.map((t) => t.id);

// Footnote: links to the source and gets an id so the source can link back (GFM [^n] renders the same way).
const Ref = ({ n, k }: { n: number; k: string }) => <sup id={`ref-${n}-${k}`}><a href={`#src-${n}`} aria-label={`출처 ${n}`}>[{n}]</a></sup>;

function SingleMaltBody() {
  return (
    <div className="wk-prose">
      <h2 id="자세히">자세히</h2>
      <p>싱글 몰트는 <strong>한 곳의 증류소</strong>에서 <strong>맥아 보리(몰트)</strong>만을 원료로 만든 위스키를 말합니다. 여러 증류소의 몰트를 섞거나 옥수수·밀 같은 다른 곡물로 만든 그레인 위스키를 섞으면 싱글 몰트라고 부를 수 없습니다.</p>
      <p>&lsquo;싱글&rsquo;은 증류소가 하나라는 뜻이지 한 통에서 나왔다는 뜻이 아닙니다. 대부분의 싱글 몰트는 같은 증류소의 여러 통을 섞어 맛을 맞춥니다. 한 통에서만 병입한 것은 따로 <a href="#">싱글 캐스크</a>라고 부릅니다.</p>
      <h2 id="법적-정의">법적 정의</h2>
      <h3>스코틀랜드</h3>
      <p>스카치 위스키 규정은 싱글 몰트 스카치를 한 증류소에서 물과 맥아 보리만으로, 팟 스틸 단식 증류로 만든 스카치 위스키로 정합니다.<Ref n={1} k="a" /> 스카치 위스키이므로 스코틀랜드에서 700리터 이하 오크통에 3년 이상 숙성해야 합니다.<Ref n={1} k="b" /></p>
      <blockquote>나라마다 기준이 다릅니다. 스코틀랜드 밖의 &lsquo;싱글 몰트&rsquo;는 그 나라 법이나 협회 기준을 따릅니다.</blockquote>
      <h2 id="실제로는">실제로는</h2>
      <ul>
        <li>라벨의 숙성 연수는 섞인 원액 가운데 <strong>가장 어린 것</strong>의 나이입니다.<Ref n={2} k="a" /></li>
        <li>숙성 연수를 적지 않은 제품은 NAS(No Age Statement)라고 부릅니다. <a href="#">숙성 연수 표기와 NAS</a></li>
      </ul>
      <h2 id="헷갈리는-개념">헷갈리는 개념</h2>
      <div className="wk-table-wrap">
        <table>
          <thead><tr><th scope="col">구분</th><th scope="col">싱글 몰트</th><th scope="col">블렌디드 몰트</th><th scope="col">블렌디드</th></tr></thead>
          <tbody>
            <tr><th scope="row">증류소</th><td>한 곳</td><td>여러 곳</td><td>여러 곳</td></tr>
            <tr><th scope="row">원료</th><td>맥아 보리</td><td>맥아 보리</td><td>몰트 + 그레인</td></tr>
          </tbody>
        </table>
      </div>
      <p>자세한 비교는 <a href="#">싱글 몰트 vs 블렌디드</a>에서 볼 수 있습니다.</p>
    </div>
  );
}

type Source = { n: number; text: string; url?: boolean; backRef?: string };
type Doc = {
  typeLabel: string; category: string; titleKo: string; titleEn?: string; aliases: string[]; summary: string;
  reviewedAt: string; firstPublishedAt?: string; revision?: number; related: string[]; relatedNotes?: Record<string, string>; cta?: { text: string; label: string }; sources: Source[];
};

const SINGLE_MALT: Doc = {
  typeLabel: '용어', category: 'basics', titleKo: '싱글 몰트 위스키', titleEn: 'Single Malt Whisky', aliases: ['싱글몰트', 'single malt', '싱몰'],
  summary: article('single-malt').summary, reviewedAt: '2026-12-20', firstPublishedAt: '2026-12-18', revision: 3,
  related: ['blended-whisky', 'single-malt-vs-blended', 'what-is-whisky', 'scotch-regions'],
  relatedNotes: { 'blended-whisky': '싱글 몰트와 가장 많이 견주는 종류', 'single-malt-vs-blended': '두 종류의 차이를 표로', 'what-is-whisky': '위스키의 법적 정의부터', 'scotch-regions': '싱글 몰트 증류소가 모인 지역' },
  cta: { text: '싱글 몰트로 골라 보고 싶다면 위스키 주문서의 ‘종류’에서 싱글 몰트를 선택해 보세요.', label: '위스키 주문서 열기 →' },
  sources: [
    { n: 1, text: 'The Scotch Whisky Regulations 2009, 영국 법령(legislation.gov.uk) · 법령 · 2026-12-05 확인', url: true, backRef: 'ref-1-a' },
    { n: 2, text: 'Scotch Whisky Association, 병입자·생산자 가이드(2025) · 협회 · 2026-12-05 확인', backRef: 'ref-2-a' },
  ],
};

function ArticleDocument({ doc, body, preview = false, onRequest, showMobileToc = false }: { doc: Doc; body: ReactNode; preview?: boolean; onRequest?: () => void; showMobileToc?: boolean }) {
  const Title = preview ? 'h2' : 'h1';
  return (
    <article className={preview ? '' : 'px-5 py-7 sm:px-10 sm:py-10'}>
      <nav aria-label="현재 위치" className="text-sm text-[#5c4a39]">
        <ol className="flex flex-wrap items-center gap-1">
          <li><a href="#" className="inline-flex min-h-6 items-center hover:underline">위키</a> ›</li>
          <li><a href="#" className="inline-flex min-h-6 items-center hover:underline">{doc.category ? categoryName(doc.category) : '(분야 없음)'}</a> ›</li>
          <li aria-current="page">{doc.titleKo || '(제목 없음)'}</li>
        </ol>
      </nav>
      <p className="mt-4 text-xs font-semibold tracking-widest text-[#856236]">{doc.typeLabel}</p>
      <Title className="wk-serif mt-1 text-3xl font-bold leading-tight text-[#3e2a1e] sm:text-4xl">{doc.titleKo || '(제목 없음)'}</Title>
      <p className="mt-2 text-sm text-[#5c4a39]">{[doc.titleEn, doc.aliases.length ? `다른 표기: ${doc.aliases.join(', ')}` : ''].filter(Boolean).join(' · ')}</p>
      <p className="mt-1 text-sm text-[#5c4a39]">최종 검토 {doc.reviewedAt} · 출처 {doc.sources.length}건</p>
      <div className="wk-prose mt-6 rounded border border-[#3e2a1e]/20 bg-white/70 px-4 py-3 text-[#2c2c2c]">
        <span className="mb-1 block text-xs font-semibold tracking-widest text-[#856236]">요약</span>
        {doc.summary || <span className="text-[#5c4a39]">요약을 입력하면 여기에 보여요.</span>}
      </div>

      {showMobileToc && (
        <details className="wk-toc mt-6 rounded border border-[#3e2a1e]/20 bg-white/50 lg:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-[#3e2a1e]">목차</summary>
          <ol className="space-y-1 px-6 pb-3 text-sm">{TOC.map((t) => <li key={t.id}><a href={`#${t.id}`} className="inline-flex min-h-8 items-center text-[#7a4a1d]">{t.label}</a></li>)}</ol>
        </details>
      )}

      {body}

      {doc.related.length > 0 && (
        <section aria-labelledby="wk-related" className="mt-10">
          <h2 id="wk-related" className="wk-serif border-b border-[#3e2a1e]/20 pb-1 text-lg font-bold text-[#3e2a1e]">관련 문서</h2>
          <ul className="mt-2">
            {doc.related.map((s) => { const a = article(s); return <li key={s} className="py-1"><TextLink>{a.titleKo}</TextLink><span className="ml-1 text-sm text-[#5c4a39]">— {doc.relatedNotes?.[s] || TYPE_LABEL[a.type]}</span></li>; })}
          </ul>
        </section>
      )}

      {doc.cta && (
        <aside aria-labelledby="wk-cta" className="wk-order-card mt-10 p-5">
          <p className="text-xs font-semibold tracking-widest text-[#856236]">데일리 바텐더 주문서</p>
          <h2 id="wk-cta" className="wk-serif mt-1 text-lg font-bold text-[#3e2a1e]">이어서 해 보기</h2>
          <p className="mt-1 text-[15px] text-[#4a3a2e]">{doc.cta.text}</p>
          <a href="#" className="mt-3 inline-flex min-h-11 items-center rounded bg-[#2d2017] px-5 text-sm font-semibold text-[#f4f1ea]">{doc.cta.label}</a>
        </aside>
      )}

      <section aria-labelledby="wk-sources" className="mt-10">
        <h2 id="wk-sources" className="wk-serif border-b border-[#3e2a1e]/20 pb-1 text-lg font-bold text-[#3e2a1e]">참고 자료</h2>
        {doc.sources.length ? (
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[#4a3a2e]">
            {doc.sources.map((s) => (
              <li key={s.n} id={`src-${s.n}`} className="wk-source">
                {s.text}
                {s.url && <> <a href="#" className="text-[#7a4a1d] underline">원문<span className="sr-only">(새 창)</span></a></>}
                {s.backRef && <> <a href={`#${s.backRef}`} aria-label={`본문 ${s.n}번 인용으로 돌아가기`} className="text-[#7a4a1d] underline">↩ 본문</a></>}
              </li>
            ))}
          </ol>
        ) : <p className="mt-2 text-sm text-[#5c4a39]">출처를 추가하면 여기에 보여요. (출처가 1건 이상 있어야 공개할 수 있어요)</p>}
      </section>

      <footer className="mt-10 border-t border-dashed border-[#3e2a1e]/30 pt-5 text-xs text-[#5c4a39]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p>{doc.firstPublishedAt ? `처음 공개 ${doc.firstPublishedAt} · 개정판 ${doc.revision}` : '아직 공개 전'}</p>
          {!preview && <button type="button" onClick={onRequest} className="min-h-11 rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e] hover:bg-[#3e2a1e]/5">이 문서의 정보 수정 요청</button>}
        </div>
        <p className="mt-4 text-sm">{SERVICE_NOTE}</p>
      </footer>
    </article>
  );
}

function useActiveHeading(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setActive(top.target.id);
    }, { rootMargin: '-80px 0px -60% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [ids]);
  return [active, setActive] as const;
}

function CategoryRail({ current, currentSlug }: { current: string; currentSlug: string }) {
  return (
    <nav aria-label="분야" className="hidden xl:block">
      <div className="sticky top-24 text-[15px]">
        <p className="mb-2 text-sm text-white/70">분야</p>
        <ul className="space-y-0.5">
          {CATEGORIES.map((c) => (
            <li key={c.code}>
              <a href="#" className={`flex min-h-8 items-center gap-1 ${c.code === current ? 'font-semibold text-[#f4e6cc]' : 'text-white/80 hover:text-white'}`}>
                {c.name}<span className="text-sm font-normal text-white/60">{c.count}</span>
              </a>
              {c.code === current && (
                <ul className="mb-2 border-l border-white/25 pl-3">
                  {ARTICLES.filter((a) => a.category === c.code).map((a) => (
                    <li key={a.slug}><a href="#" aria-current={a.slug === currentSlug ? 'page' : undefined} className={`flex min-h-8 items-center ${a.slug === currentSlug ? 'font-semibold text-[#e8c88f]' : 'text-white/80 hover:text-white'}`}>{a.titleKo}</a></li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

function LoginRequiredDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="wk-login-title">
      <h2 id="wk-login-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">로그인하면 수정 요청을 보낼 수 있어요</h2>
      <p className="mt-2 text-[15px] text-[#2c2c2c]">로그인한 뒤 이 문서의 수정 요청 화면으로 바로 이어집니다.</p>
      <p className="mt-1 text-sm text-[#5c4a39]">닫으면 지금 보던 자리에 그대로 있어요. 문서는 운영자가 확인한 뒤에 바뀝니다.</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">닫기</button>
        <a href="#" data-autofocus className="inline-flex min-h-11 items-center rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">로그인하고 계속</a>
      </div>
    </Dialog>
  );
}

export function WikiArticle({ signedIn = false, loginOpen = false }: { signedIn?: boolean; loginOpen?: boolean }) {
  const [askLogin, setAskLogin] = useState(loginOpen);
  const [moved, setMoved] = useState(false);
  const [active, setActive] = useActiveHeading(TOC_IDS);
  const request = () => (signedIn ? setMoved(true) : setAskLogin(true));
  return (
    <div className="wk-wood">
      <a href="#wk-main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-20 focus:bg-white focus:px-3 focus:py-2 focus:text-black">본문으로</a>
      <WikiHeader />
      <div className="mx-auto grid max-w-[1280px] gap-6 px-3 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_220px] xl:grid-cols-[220px_minmax(0,1fr)_220px]">
        <CategoryRail current="basics" currentSlug="single-malt" />

        <main id="wk-main">
          <Paper>
            <ArticleDocument doc={SINGLE_MALT} body={<SingleMaltBody />} onRequest={request} showMobileToc />
            {moved && <p role="status" className="mx-5 mb-6 rounded bg-[#3e2a1e]/10 p-3 text-sm text-[#3e2a1e] sm:mx-10">(프로토타입) 수정 요청 화면 /contribute/wiki/single-malt 로 이동합니다.</p>}
          </Paper>
        </main>

        <nav aria-label="목차" className="hidden lg:block">
          <div className="sticky top-24 text-[15px]">
            <p className="mb-2 text-sm text-white/70">목차</p>
            <ol className="border-l border-white/25 pl-3">
              {TOC.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} onClick={() => setActive(t.id)} aria-current={active === t.id ? 'location' : undefined} className={`flex min-h-8 items-center ${active === t.id ? 'font-semibold text-[#e8c88f]' : 'text-white/80 hover:text-white'}`}>{t.label}</a>
                </li>
              ))}
            </ol>
            <button type="button" onClick={request} className="mt-6 min-h-11 text-left text-white/80 underline underline-offset-4 hover:text-white">정보 수정 요청</button>
          </div>
        </nav>
      </div>
      <LoginRequiredDialog open={askLogin} onClose={() => setAskLogin(false)} />
    </div>
  );
}

/* ── Category list ─────────────────────────────────────── */
export function WikiCategory({ code = 'basics' }: { code?: string }) {
  const c = CATEGORIES.find((x) => x.code === code)!;
  const list = ARTICLES.filter((a) => a.category === code);
  return (
    <div className="wk-wood">
      <WikiHeader />
      <main className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div className="px-5 py-7 sm:px-10">
            <nav aria-label="현재 위치" className="text-sm text-[#5c4a39]"><ol className="flex gap-1"><li><a href="#" className="inline-flex min-h-6 items-center hover:underline">위키</a> ›</li><li aria-current="page">{c.name}</li></ol></nav>
            <h1 className="wk-serif mt-3 text-2xl font-bold text-[#3e2a1e]">{c.name}</h1>
            <p className="mt-1 text-[15px] text-[#4a3a2e]">{c.desc}</p>
            <p className="mt-4 text-sm text-[#4a3a2e]">문서 {list.length}개 · 가나다순</p>
            <ul className="mt-1">{[...list].sort((x, y) => x.titleKo.localeCompare(y.titleKo, 'ko')).map((a) => <ArticleRow key={a.slug} a={a} />)}</ul>
            <h2 className="mt-8 text-sm font-semibold text-[#3e2a1e]">다른 분야</h2>
            <div className="mt-2"><CategoryChips current={code} /></div>
          </div>
        </Paper>
      </main>
    </div>
  );
}

/* ── 404 / archived ────────────────────────────────────── */
export function WikiNotFound() {
  return (
    <div className="wk-wood">
      <WikiHeader search={false} />
      <main className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div className="px-5 py-10 sm:px-10">
            <p className="text-sm text-[#5c4a39]">404</p>
            <h1 className="wk-serif mt-1 text-2xl font-bold text-[#3e2a1e]">문서를 찾을 수 없어요</h1>
            <p className="mt-2 text-[15px] text-[#4a3a2e]">주소가 바뀌었거나 공개가 끝난 문서예요. 검색하거나 분야에서 찾아 보세요.</p>
            <form role="search" className="mt-5 flex gap-2" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="wk-404-q" className="sr-only">위키 검색</label>
              <input id="wk-404-q" className="wk-field" placeholder="용어 검색" />
              <button className="min-h-11 shrink-0 rounded bg-[#2d2017] px-5 text-sm font-semibold text-[#f4f1ea]">찾기</button>
            </form>
            <div className="mt-6"><CategoryChips /></div>
            <a href="#" className="mt-6 inline-flex min-h-11 items-center text-sm text-[#7a4a1d] underline">위키 메인으로</a>
          </div>
        </Paper>
      </main>
    </div>
  );
}

/* ── Search ────────────────────────────────────────────── */
// Design F-4: a 1-character query only matches a title or alias exactly.
function search(q: string, category: string) {
  const n = norm(q);
  if (!n) return [];
  const exactOnly = [...n].length < 2;
  const scored = ARTICLES.filter((a) => !category || a.category === category).map((a) => {
    const names = [a.titleKo, a.titleEn ?? '', ...(a.aliases ?? [])];
    const exact = names.find((x) => norm(x) === n);
    const hitAlias = exact ?? (exactOnly ? undefined : names.find((x) => norm(x).startsWith(n)) ?? names.find((x) => norm(x).includes(n)));
    const score = exact ? 100 : exactOnly ? 0 : names.some((x) => norm(x).startsWith(n)) ? 80 : hitAlias ? 60 : norm(a.summary).includes(n) ? 40 : 0;
    const hit = hitAlias && norm(hitAlias) !== norm(a.titleKo) ? `다른 표기 "${hitAlias}"(으)로 찾음` : score === 40 ? '요약에서 찾음' : undefined;
    return { a, score, hit };
  });
  return scored.filter((s) => s.score > 0).sort((x, y) => y.score - x.score);
}

const urlParam = (k: string) => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(k));

export function WikiSearch({ initialQuery = '싱글 몰트' }: { initialQuery?: string }) {
  const [q, setQ] = useState(() => urlParam('q') ?? initialQuery);
  const [category, setCategory] = useState(() => urlParam('category') ?? '');
  const results = useMemo(() => search(q, category), [q, category]);
  const statusText = q.trim() ? `"${q}" 검색 결과 ${results.length}건` : '검색어를 입력해 주세요';
  const [announced, setAnnounced] = useState(statusText);
  useEffect(() => { const t = setTimeout(() => setAnnounced(statusText), 300); return () => clearTimeout(t); }, [statusText]);
  const short = [...norm(q)].length === 1;
  // Keep the query in the URL so Back from a document restores it (real build: /wiki/search?q=&category=).
  useEffect(() => {
    const u = new URL(window.location.href);
    if (q) u.searchParams.set('q', q); else u.searchParams.delete('q');
    if (category) u.searchParams.set('category', category); else u.searchParams.delete('category');
    window.history.replaceState(window.history.state, '', u);
  }, [q, category]);
  return (
    <div className="wk-wood">
      <WikiHeader search={false} />
      <main className="mx-auto max-w-[860px] px-4 py-8 md:px-6">
        <Paper>
          <div className="px-5 py-7 sm:px-10">
            <h1 className="sr-only">위키 검색</h1>
            <form role="search" className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="wk-q" className="sr-only">검색어</label>
              <div className="relative flex-1">
                <input id="wk-q" className="wk-field pr-11" value={q} maxLength={50} onChange={(e) => setQ(e.target.value)} />
                {q && <button type="button" aria-label="검색어 지우기" onClick={() => setQ('')} className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-[#5c4a39]">×</button>}
              </div>
              <label htmlFor="wk-cat" className="sr-only">분야</label>
              <select id="wk-cat" className="wk-field sm:w-40 sm:shrink-0" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">분야 전체</option>
                {CATEGORIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </form>
            <p className="mt-2 text-xs text-[#5c4a39]">입력해 보세요: 싱글몰트 · SINGLE-MALT · 피티드 · 셰리 오크 · 없는말</p>
            <p aria-live="polite" className="sr-only">{announced}</p>
            <p id="wk-status" className="mt-5 flex flex-wrap items-center gap-x-2 text-sm text-[#4a3a2e]">
              <span aria-hidden="true">{statusText}</span>
              {category && <span>· 분야: {categoryName(category)} <button type="button" onClick={() => setCategory('')} className="min-h-6 text-[#7a4a1d] underline">분야 해제</button></span>}
            </p>
            {short && <p className="mt-1 text-sm text-[#5c4a39]">한 글자는 제목이 정확히 같은 문서만 찾아요. 두 글자 이상 입력하면 더 찾아 드려요.</p>}
            {results.length > 0 ? (
              <ul className="mt-2">{results.map(({ a, hit }) => <ArticleRow key={a.slug} a={a} hit={hit} />)}</ul>
            ) : q.trim() ? (
              <div className="mt-4 rounded border border-dashed border-[#3e2a1e]/30 p-5 text-[15px] text-[#3e2a1e]">
                <p className="font-semibold">찾는 문서가 아직 없어요.</p>
                <p className="mt-1 text-sm text-[#4a3a2e]">{category ? '분야를 해제하거나 ' : ''}철자를 확인하거나 더 짧게 검색해 보세요. 분야별 목록에서 찾을 수도 있어요.</p>
                <div className="mt-3"><CategoryChips /></div>
                <p className="mt-4 text-sm text-[#4a3a2e]">찾는 술을 바로 골라 보고 싶다면 <TextLink>위스키 추천 받기 →</TextLink></p>
              </div>
            ) : null}
          </div>
        </Paper>
      </main>
    </div>
  );
}

/* ── Correction request (logged-in user) ───────────────── */
export function CorrectionForm() {
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState(false);
  const ready = problem.trim().length >= 10;
  return (
    <div className="wk-wood flex justify-center px-4 py-10">
      <main className="w-full max-w-xl">
        <a href="#" className="mb-4 inline-flex min-h-11 items-center text-sm text-white/70">← 싱글 몰트 위스키</a>
        <Paper>
          <div className="px-5 py-7 sm:px-8">
            {sent ? (
              <div role="status">
                <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">수정 요청을 보냈어요</h1>
                <p className="mt-2 text-[15px] text-[#4a3a2e]">운영자가 확인한 뒤 반영 여부를 알려 드려요. 문서는 바로 바뀌지 않아요.</p>
                <a href="#" className="mt-4 inline-flex min-h-11 items-center text-sm text-[#7a4a1d] underline">내 요청 확인 (내 제보 › 위키 수정 요청)</a>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); if (ready) setSent(true); }} className="space-y-5">
                <div>
                  <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">정보 수정 요청</h1>
                  <p className="mt-1 text-sm text-[#5c4a39]">대상 문서: <strong>싱글 몰트 위스키</strong></p>
                </div>
                <div>
                  <label htmlFor="wk-prob" className="mb-1 block text-sm font-semibold text-[#3e2a1e]">무엇이 잘못됐나요? <span className="text-[#9a3b1f]">(필수)</span></label>
                  <textarea id="wk-prob" rows={4} maxLength={2000} className="wk-field" value={problem} onChange={(e) => setProblem(e.target.value)} aria-describedby="wk-prob-help" />
                  <p id="wk-prob-help" className="mt-1 text-xs text-[#5c4a39]">10자 이상 · {problem.length}/2000 · 이메일·전화번호는 적지 말아 주세요</p>
                </div>
                <div>
                  <label htmlFor="wk-sec" className="mb-1 block text-sm font-semibold text-[#3e2a1e]">어느 부분인가요? <span className="font-normal text-[#5c4a39]">(선택)</span></label>
                  <select id="wk-sec" className="wk-field"><option>문서 전체</option><option>요약</option>{TOC.map((t) => <option key={t.id}>{t.label}</option>)}</select>
                </div>
                <details className="wk-toc rounded border border-[#3e2a1e]/20">
                  <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-[#3e2a1e]">자세히 쓰기 (선택)</summary>
                  <div className="space-y-4 px-3 pb-3">
                    <div>
                      <label htmlFor="wk-cur" className="mb-1 block text-sm text-[#3e2a1e]">지금 적힌 내용</label>
                      <textarea id="wk-cur" rows={2} maxLength={1000} className="wk-field" placeholder="문서에서 문장을 복사해 붙여 넣어 주세요" />
                    </div>
                    <div>
                      <label htmlFor="wk-sug" className="mb-1 block text-sm text-[#3e2a1e]">이렇게 고치면 좋겠어요</label>
                      <textarea id="wk-sug" rows={3} maxLength={4000} className="wk-field" />
                    </div>
                    <div>
                      <label htmlFor="wk-src" className="mb-1 block text-sm text-[#3e2a1e]">근거 자료 링크</label>
                      <input id="wk-src" type="url" className="wk-field" placeholder="https://" />
                    </div>
                  </div>
                </details>
                {!ready && <p className="text-sm text-[#5c4a39]">&lsquo;무엇이 잘못됐나요?&rsquo;를 10자 이상 쓰면 보낼 수 있어요.</p>}
                <button disabled={!ready} className="min-h-11 w-full rounded bg-[#2d2017] text-sm font-semibold text-[#f4f1ea]">보내기</button>
              </form>
            )}
          </div>
        </Paper>
      </main>
    </div>
  );
}

/* ── My requests (/contribute/mine, wiki tab) ──────────── */
const MY_REQUESTS = [
  { id: 44, slug: 'scotch-regions', state: '추가 정보 요청', at: '12-22', note: '근거가 되는 자료 링크를 알려 주실 수 있을까요?', reply: true },
  { id: 43, slug: 'gin', state: '접수됨', at: '12-21', note: '', cancel: true },
  { id: 41, slug: 'sherry-cask', state: '수락 · 반영 대기', at: '12-19', note: '좋은 지적 감사합니다. 셰리 종류별 차이를 문서에 추가할게요.' },
  { id: 39, slug: 'peat', state: '일부 수락 · 반영 대기', at: '12-17', note: '연기 향 설명은 고치고, ppm 수치는 공식 자료가 없어 넣지 않을게요.' },
  { id: 38, slug: 'single-malt', state: '반영됨 · 개정판 3', at: '12-15', note: '숙성 연수 설명을 고쳤어요.' },
  { id: 35, slug: 'blended-whisky', state: '반려', at: '12-10', note: '공식 자료에서 확인되지 않아 이번에는 반영하지 않았어요.' },
];

export function MyRequests() {
  return (
    <div className="wk-wood flex justify-center px-4 py-10">
      <main className="w-full max-w-2xl">
        <Paper>
          <div className="px-5 py-7 sm:px-8">
            <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">내 제보</h1>
            <nav aria-label="제보 종류" className="mt-4 flex gap-1 border-b border-[#3e2a1e]/20">
              <a href="#" className="flex min-h-11 items-center px-3 text-sm text-[#5c4a39]">위스키 정보</a>
              <a href="#" aria-current="page" className="flex min-h-11 items-center border-b-2 border-[#2d2017] px-3 text-sm font-semibold text-[#2d2017]">위키 수정 요청</a>
            </nav>
            <ul className="mt-2">
              {MY_REQUESTS.map((r) => (
                <li key={r.id} className="border-b border-[#3e2a1e]/15 py-4 last:border-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <a href="#" className="inline-flex min-h-6 min-w-6 items-center font-semibold text-[#3e2a1e] underline underline-offset-4">{article(r.slug).titleKo}</a>
                    <span className="wk-chip">{r.state}</span>
                    <span className="text-xs text-[#5c4a39]">#{r.id} · 접수 {r.at}</span>
                    {r.cancel && <button type="button" className="ml-auto min-h-11 rounded border border-[#3e2a1e]/30 px-3 text-sm text-[#3e2a1e]">요청 취소</button>}
                    {r.reply && <button type="button" className="ml-auto min-h-11 rounded bg-[#2d2017] px-3 text-sm font-semibold text-[#f4f1ea]">답변하기 (1회)</button>}
                  </div>
                  {r.note && <p className="mt-1 text-[15px] text-[#4a3a2e]">운영자 답변: {r.note}</p>}
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-1 text-sm text-[#4a3a2e]">
              <div><dt className="inline font-semibold">반영 대기</dt> <dd className="inline">운영자가 받아들였고, 문서를 고쳐 공개하면 &lsquo;반영됨&rsquo;으로 바뀌어요.</dd></div>
              <div><dt className="inline font-semibold">개정판</dt> <dd className="inline">문서를 고쳐 다시 공개할 때마다 1씩 올라가는 번호예요.</dd></div>
              <div><dt className="inline font-semibold">추가 정보 요청</dt> <dd className="inline">운영자가 근거를 더 묻는 상태예요. &lsquo;답변하기&rsquo;로 한 번 답할 수 있고, 답하면 다시 검토해요.</dd></div>
            </dl>
          </div>
        </Paper>
      </main>
    </div>
  );
}

/* ── Admin shared ──────────────────────────────────────── */
// Same look as the existing AdminSwitch (src/app/admin/_components/AdminSwitch.tsx), extended with two wiki keys.
function AdminTabs({ active }: { active: 'wiki' | 'requests' }) {
  const tabs = [['contributions', '위스키 정보 제보'], ['lounge', '라운지 신고'], ['wiki', '위키 문서'], ['requests', '위키 요청 3']] as const;
  return (
    <nav aria-label="운영 메뉴" className="mb-5 flex flex-wrap gap-2">
      {tabs.map(([k, l]) => <a key={k} href="#" aria-current={k === active ? 'page' : undefined} className={`flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-sm border px-3 text-sm ${k === active ? 'border-[#2d2017] bg-[#2d2017] font-bold text-white' : 'border-[#4a3728]/30 text-[#2c2c2c] hover:border-[#2d2017]'}`}>{l}</a>)}
    </nav>
  );
}

function FilterTabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`min-h-11 rounded border px-3 text-sm ${value === v ? 'border-[#2d2017] bg-[#2d2017] text-[#f4f1ea]' : 'border-[#3e2a1e]/30 text-[#3e2a1e]'}`}>{l}</button>)}
    </div>
  );
}

function AdminPage({ active, children, banner }: { active: 'wiki' | 'requests'; children: ReactNode; banner?: ReactNode }) {
  return (
    <div className="wk-wood px-3 py-6 sm:px-6">
      <main className="mx-auto max-w-[1280px]">
        {banner}
        <Paper>
          <div className="px-4 py-5 sm:px-6">
            <AdminTabs active={active} />
            {children}
          </div>
        </Paper>
      </main>
    </div>
  );
}

/* ── Admin: article list ───────────────────────────────── */
const ADMIN_ROWS = [
  { slug: 'single-malt', state: '공개', published: '2026-12-20', reviewed: '2026-12-20', due: '2027-12-20' },
  { slug: 'sherry-cask', state: '공개 · 변경 있음', published: '2026-12-20', reviewed: '2026-12-20', due: '2027-12-20' },
  { slug: 'peat', state: '공개', published: '2026-12-19', reviewed: '2025-12-01', due: '2026-12-01 지남' },
  { slug: 'gin', state: '초안', published: '—', reviewed: '—', due: '—' },
  { slug: 'blended-whisky', state: '보관', published: '2026-12-12', reviewed: '2026-12-12', due: '—' },
] as const;
const ARTICLE_STATES = [['all', '전체'], ['초안', '초안'], ['공개', '공개'], ['공개 · 변경 있음', '공개+변경'], ['보관', '보관'], ['review', '재검토 필요 1']] as const;

export function AdminWikiList() {
  const [state, setState] = useState<(typeof ARTICLE_STATES)[number][0]>('all');
  const rows = ADMIN_ROWS.filter((r) => state === 'all' || (state === 'review' ? r.due.endsWith('지남') : r.state === state));
  return (
    <AdminPage active="wiki">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">위키 문서</h1>
        <span className="text-sm text-[#5c4a39]">공개 3 · 초안 1 · 보관 1</span>
        <a href="#" className="ml-auto inline-flex min-h-11 items-center rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">새 문서</a>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <FilterTabs label="상태" value={state} options={ARTICLE_STATES} onChange={setState} />
        <label className="flex items-center gap-2 whitespace-nowrap text-sm text-[#3e2a1e]">분야<select className="wk-field w-40"><option>전체</option>{CATEGORIES.map((c) => <option key={c.code}>{c.name}</option>)}</select></label>
      </div>
      <div className="wk-table-wrap mt-4">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-[#3e2a1e]/25 text-[#5c4a39]"><tr><th scope="col" className="py-2">제목</th><th scope="col">분야</th><th scope="col">상태</th><th scope="col">최종 공개</th><th scope="col">최종 검토</th><th scope="col">재검토 기한</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug} className="border-b border-[#3e2a1e]/10">
                <th scope="row" className="py-1"><a href="#" className="inline-flex min-h-11 min-w-11 items-center font-semibold text-[#3e2a1e] underline underline-offset-4">{article(r.slug).titleKo}</a></th>
                <td>{categoryName(article(r.slug).category)}</td><td><span className="wk-chip">{r.state}</span></td><td>{r.published}</td><td>{r.reviewed}</td>
                <td className={r.due.endsWith('지남') ? 'font-semibold text-[#9a3b1f]' : ''}>{r.due}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="py-6 text-center text-sm text-[#5c4a39]">이 상태의 문서가 없어요.</p>}
      </div>
      <p className="mt-3 text-xs text-[#5c4a39]">재검토 기한: 최종 검토일로부터 1년. 기한이 지나면 &lsquo;재검토 필요&rsquo;에 모여요.</p>
    </AdminPage>
  );
}

/* ── Admin: editor (edit / new) ────────────────────────── */
const SAMPLE_MD = `## 자세히\n셰리 캐스크는 **셰리 와인**을 담았던 오크통입니다.[^1]\n\n- 말린 과일, 견과류 같은 향으로 표현되곤 합니다\n- 올로로소, 페드로 히메네스 등 셰리 종류에 따라 다릅니다\n\n## 법적 정의\n별도의 법적 정의는 없습니다. 연기 향과의 차이는 [피트와 스모키](/wiki/peat)를 보세요.`;

// Prototype-only body renderer: ##, -, **, [text](url) and [^n]. The real build uses the public page's react-markdown renderer.
function MiniMarkdown({ md }: { md: string }) {
  const blocks = md.split(/\n{2,}/).filter((b) => b.trim());
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|\[\^\d+\]|\[[^\]]+\]\([^)]+\))/).map((p, i) => {
    if (p.startsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^\[\^\d+\]$/.test(p)) return <sup key={i}><a href="#">[{p.slice(2, -1)}]</a></sup>;
    const link = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    return link ? <a key={i} href="#">{link[1]}</a> : p;
  });
  return (
    <div className="wk-prose">
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        const head = lines[0].startsWith('## ');
        const rest = head ? lines.slice(1) : lines;
        return (
          <div key={i}>
            {head && <h3 className="wk-serif !text-[1.35em]">{lines[0].slice(3)}</h3>}
            {rest.length > 0 && (rest.every((l) => l.startsWith('- ')) ? <ul>{rest.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul> : <p>{inline(rest.join(' '))}</p>)}
          </div>
        );
      })}
    </div>
  );
}

type EditorMode = 'edit' | 'new';
type DialogKind = 'publish' | 'archive' | null;
type SourceRow = { id: number; title: string; publisher: string; url: string; kind: string; checked: string };
const today = () => new Date().toISOString().slice(0, 10);
const SOURCE_KINDS = ['법령', '협회', '제조사', '학술', '언론'];
const slugSuggest = (en: string) => en.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function PendingLinkHint({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <fieldset className="mt-4 rounded border border-[#e0a35c] bg-[#f3e2c7] p-3">
      <legend className="px-1 text-sm font-semibold text-[#5a3410]">반영 대기 요청 1건</legend>
      <p className="text-sm text-[#5a3410]">이번 공개에서 고친 내용이면 체크하세요. 체크하지 않으면 요청은 계속 &lsquo;반영 대기&rsquo;에 남아요.</p>
      <label className="mt-1 flex min-h-11 items-center gap-2 text-sm text-[#3e2a1e]"><input type="checkbox" className="h-6 w-6" checked={checked} onChange={(e) => onChange(e.target.checked)} /> #41 &ldquo;올로로소와 PX 차이 설명 필요&rdquo;</label>
    </fieldset>
  );
}

export function AdminEditor({ conflict = false, mode = 'edit', initialDialog = null }: { conflict?: boolean; mode?: EditorMode; initialDialog?: DialogKind }) {
  const isNew = mode === 'new';
  const start = isNew
    ? { titleKo: '', titleEn: '', summary: '', md: '', aliases: [] as string[], category: '', slug: '', relNote: '', sources: [] as SourceRow[] }
    : { titleKo: '셰리 캐스크', titleEn: 'Sherry Cask', summary: article('sherry-cask').summary, md: SAMPLE_MD, aliases: ['셰리 오크', 'sherry oak'], category: 'cask', slug: 'sherry-cask', relNote: '셰리 캐스크와 자주 함께 고르는 향', sources: [{ id: 1, title: '제조사 공정 안내', publisher: '제조사', url: 'https://example.com/process', kind: '제조사', checked: '2026-12-21' }] as SourceRow[] };
  const [f, setF] = useState(start);
  const [saved, setSaved] = useState({ snapshot: JSON.stringify(start), at: isNew ? '' : '12-21 14:02' });
  const dirty = JSON.stringify(f) !== saved.snapshot;
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [alias, setAlias] = useState('');
  const aliasTaken = norm(alias) === norm('싱글몰트');
  const [dialog, setDialog] = useState<DialogKind>(initialDialog);
  const [reason, setReason] = useState(isNew ? '첫 공개' : '');
  const [linkReq, setLinkReq] = useState(false);
  const [result, setResult] = useState('');
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('');
  const set = <K extends keyof typeof start>(k: K, v: (typeof start)[K]) => setF((x) => ({ ...x, [k]: v }));
  const setSource = (id: number, k: keyof SourceRow, v: string) => set('sources', f.sources.map((s) => (s.id === id ? { ...s, [k]: v } : s)));

  // Warn before leaving with unsaved input (real build: also keep input in sessionStorage when a save returns 401).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const saveDraft = () => { const d = new Date(); setSaved({ snapshot: JSON.stringify(f), at: `${d.getMonth() + 1}-${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }); };
  const sourcesForDoc: Source[] = f.sources.filter((s) => s.title.trim()).map((s, i) => ({ n: i + 1, text: [s.title, s.publisher, s.kind, s.checked && `${s.checked} 확인`].filter(Boolean).join(' · '), url: !!s.url }));
  const doc: Doc = { typeLabel: '용어', category: f.category, titleKo: f.titleKo, titleEn: f.titleEn, aliases: f.aliases, summary: f.summary, reviewedAt: isNew ? '—' : '2026-12-21', firstPublishedAt: isNew ? undefined : '2026-12-18', revision: 2, related: isNew ? [] : ['peat'], relatedNotes: { peat: f.relNote }, cta: isNew ? undefined : { text: '셰리 캐스크 향이 궁금하다면 위스키 주문서의 향 항목에서 ‘과일’을 골라 보세요.', label: '위스키 주문서 열기 →' }, sources: sourcesForDoc };
  const nextRev = isNew ? 1 : 3;
  // Pre-publish checks shown in the publish dialog; the server re-checks them (PUBLISH_REQUIREMENTS).
  const brokenLinks = [...f.md.matchAll(/\]\(\/wiki\/([a-z0-9-]+)\)/g)].map((m) => m[1]).filter((s) => !PUBLIC_SLUGS.has(s));
  const checks = [
    { ok: !!f.titleKo.trim(), label: '제목' },
    { ok: !!f.category, label: '분야' },
    { ok: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug), label: '주소(슬러그)' },
    { ok: !!f.summary.trim(), label: '요약' },
    { ok: sourcesForDoc.length > 0, label: `출처 ${sourcesForDoc.length}건` },
    { ok: brokenLinks.length === 0, label: brokenLinks.length ? `공개되지 않은 문서로 가는 링크 ${brokenLinks.length}개 (${brokenLinks.join(', ')})` : '본문 링크 확인' },
  ];
  const canPublish = checks.every((c) => c.ok) && !!reason.trim();
  const copyInput = async () => {
    const text = [`제목: ${f.titleKo} / ${f.titleEn}`, `다른 표기: ${f.aliases.join(', ')}`, `요약: ${f.summary}`, `주소: ${f.slug} · 분야: ${categoryName(f.category)}`, `관련 문서 설명: ${f.relNote}`, '', f.md, '', '출처:', ...f.sources.map((x) => `- ${x.title} · ${x.publisher} · ${x.url} · ${x.checked}`)].join('\n');
    try { await navigator.clipboard.writeText(text); setCopied('ok'); } catch { setCopied('fail'); const md = document.getElementById('wk-md') as HTMLTextAreaElement | null; md?.focus(); md?.select(); }
  };

  const banner = (
    <>
      {conflict && (
        <div role="alert" className="mb-3 rounded border border-[#e0a35c] bg-[#3a2410] p-3 text-sm text-[#f6dcb8]">
          <p>다른 곳에서 이 문서가 먼저 저장됐어요. 지금 입력한 내용은 그대로 두었어요. 최신 내용을 확인한 뒤 내 입력을 합쳐 다시 저장해 주세요.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href="#" className="inline-flex min-h-11 items-center rounded border border-[#e0a35c] px-3 text-[#f6dcb8] underline">최신 내용 새 창에서 보기<span className="sr-only">(새 창)</span> ↗</a>
            <button type="button" onClick={copyInput} className="min-h-11 rounded bg-[#f6dcb8] px-3 font-semibold text-[#3a2410]">내 입력 복사</button>
            <span role="status" className="self-center">{copied === 'ok' ? '복사했어요.' : copied === 'fail' ? '복사가 막혔어요. 본문을 선택해 두었으니 Ctrl+C로 직접 복사하세요(제목·요약·출처는 각 칸에서).' : ''}</span>
          </div>
        </div>
      )}
      {result && <p role="status" className="mb-3 rounded border border-[#8fbf8f] bg-[#16301a] p-3 text-sm text-[#d6f0d6]">{result}</p>}
    </>
  );

  return (
    <AdminPage active="wiki" banner={banner}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">{isNew ? '새 문서' : '셰리 캐스크'}</h1>
        <span className="wk-chip">{isNew ? '초안 · 공개 이력 없음' : '공개 · 변경 있음'}</span>
        <span className="text-xs text-[#5c4a39]">{!isNew && '공개 중인 개정판 2 · '}{dirty ? <strong className="text-[#9a3b1f]">● 저장 안 됨</strong> : saved.at ? `초안 저장 ${saved.at}` : '아직 저장 안 함'}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {!isNew && <a href="#" className="inline-flex min-h-11 items-center px-2 text-sm text-[#7a4a1d] underline">공개 문서 열기<span className="sr-only">(새 창)</span> ↗</a>}
          <button type="button" onClick={saveDraft} disabled={!dirty} className="min-h-11 rounded border border-[#3e2a1e]/40 px-3 text-sm text-[#3e2a1e]">초안 저장</button>
          <button type="button" onClick={() => { setReason(isNew ? '첫 공개' : ''); setDialog('publish'); }} className="min-h-11 rounded bg-[#2d2017] px-3 text-sm font-semibold text-[#f4f1ea]">공개하기…</button>
          {!isNew && <button type="button" onClick={() => { setReason(''); setDialog('archive'); }} className="min-h-11 rounded px-3 text-sm text-[#9a3b1f] underline">보관…</button>}
        </div>
      </div>

      <div className="mt-4 flex gap-1 lg:hidden" role="tablist" aria-label="편집 보기">
        {(['edit', 'preview'] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-11 flex-1 rounded border border-[#3e2a1e]/30 text-sm ${tab === t ? 'bg-[#2d2017] text-[#f4f1ea]' : 'text-[#3e2a1e]'}`}>{t === 'edit' ? '입력' : '미리보기'}</button>)}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        {/* Writing order: title → aliases → summary → body → sources; publishing settings folded below. */}
        <div className={`space-y-5 ${tab === 'preview' ? 'hidden lg:block' : ''}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold text-[#3e2a1e]">제목(한) <span className="font-normal text-[#9a3b1f]">필수</span><input className="wk-field mt-1 text-base font-normal" value={f.titleKo} onChange={(e) => set('titleKo', e.target.value)} /></label>
            <label className="text-sm font-semibold text-[#3e2a1e]">제목(영)<input className="wk-field mt-1 text-base font-normal" value={f.titleEn} onChange={(e) => set('titleEn', e.target.value)} /></label>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#3e2a1e]">별칭 <span className="font-normal text-[#5c4a39]">검색에 쓰는 다른 표기</span></p>
            <ul className="mt-1 flex flex-wrap gap-1.5">{f.aliases.map((a) => <li key={a} className="wk-chip pr-0.5">{a}<button type="button" aria-label={`${a} 삭제`} onClick={() => set('aliases', f.aliases.filter((x) => x !== a))} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#9a3b1f] hover:bg-[#9a3b1f]/10">×</button></li>)}</ul>
            <div className="mt-2 flex gap-2">
              <label htmlFor="wk-alias" className="sr-only">별칭 추가</label>
              <input id="wk-alias" className="wk-field" value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="예: 셰리 통 (‘싱글 몰트’를 넣으면 충돌 예시)" aria-invalid={aliasTaken} aria-describedby="wk-alias-err" />
              <button type="button" disabled={!alias.trim() || aliasTaken} onClick={() => { set('aliases', [...f.aliases, alias.trim()]); setAlias(''); }} className="min-h-11 shrink-0 rounded border border-[#3e2a1e]/40 px-3 text-sm text-[#3e2a1e]">추가</button>
            </div>
            {aliasTaken && <p id="wk-alias-err" className="mt-1 text-xs text-[#9a3b1f]">이미 &lsquo;싱글 몰트 위스키&rsquo; 문서가 쓰는 표기예요. <a href="#" className="underline">그 문서 열기</a></p>}
          </div>
          <label className="block text-sm font-semibold text-[#3e2a1e]">요약 <span className="font-normal text-[#9a3b1f]">필수</span> <span className="font-normal text-[#5c4a39]">검색 결과 설명으로도 쓰여요 · {f.summary.length}/300</span><textarea rows={2} maxLength={300} className="wk-field mt-1 font-normal" value={f.summary} onChange={(e) => set('summary', e.target.value)} /></label>
          <div>
            <label htmlFor="wk-md" className="block text-sm font-semibold text-[#3e2a1e]">본문 <span className="font-normal text-[#5c4a39]">Markdown</span></label>
            <textarea id="wk-md" rows={12} className="wk-field mt-1 font-mono text-[13px]" value={f.md} onChange={(e) => set('md', e.target.value)} />
            <details className="wk-toc mt-1 rounded border border-[#3e2a1e]/15 text-sm text-[#4a3a2e]">
              <summary className="flex min-h-11 cursor-pointer items-center px-3">쓸 수 있는 문법</summary>
              <ul className="list-disc space-y-0.5 px-8 pb-3">
                <li><code>## 소제목</code>, <code>**굵게**</code>, <code>- 목록</code>, <code>&gt; 인용</code>, 표</li>
                <li>각주 <code>문장.[^1]</code> — 번호는 아래 출처 순서와 같아요</li>
                <li>링크 <code>[피트와 스모키](/wiki/peat)</code> — 공개된 문서만 연결돼요</li>
                <li>HTML과 이미지는 쓸 수 없어요</li>
              </ul>
            </details>
          </div>
          <fieldset className="rounded border border-[#3e2a1e]/20 p-3">
            <legend className="px-1 text-sm font-semibold text-[#3e2a1e]">출처 <span className="font-normal text-[#9a3b1f]">1건 이상 필수</span></legend>
            <ol className="space-y-3">
              {f.sources.map((s, i) => (
                <li key={s.id} className="rounded border border-[#3e2a1e]/15 bg-white/50 p-2">
                  <div className="flex items-center justify-between"><span className="text-sm font-semibold text-[#3e2a1e]">[{i + 1}]</span><button type="button" onClick={() => set('sources', f.sources.filter((x) => x.id !== s.id))} className="min-h-11 px-2 text-sm text-[#9a3b1f] underline">삭제</button></div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-xs text-[#3e2a1e]">제목<input className="wk-field mt-0.5" value={s.title} onChange={(e) => setSource(s.id, 'title', e.target.value)} /></label>
                    <label className="text-xs text-[#3e2a1e]">발행처<input className="wk-field mt-0.5" value={s.publisher} onChange={(e) => setSource(s.id, 'publisher', e.target.value)} /></label>
                    <label className="text-xs text-[#3e2a1e] sm:col-span-2">주소(URL)<input type="url" className="wk-field mt-0.5" value={s.url} onChange={(e) => setSource(s.id, 'url', e.target.value)} placeholder="https://" /></label>
                    <label className="text-xs text-[#3e2a1e]">종류<select className="wk-field mt-0.5" value={s.kind} onChange={(e) => setSource(s.id, 'kind', e.target.value)}>{SOURCE_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
                    <label className="text-xs text-[#3e2a1e]">확인일<input type="date" className="wk-field mt-0.5" value={s.checked} onChange={(e) => setSource(s.id, 'checked', e.target.value)} /></label>
                  </div>
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => set('sources', [...f.sources, { id: Date.now(), title: '', publisher: '', url: '', kind: '법령', checked: today() }])} className="mt-2 min-h-11 text-sm text-[#7a4a1d] underline">+ 출처 추가 (확인일은 오늘로 채워져요)</button>
          </fieldset>
          <details open={isNew} className="wk-toc rounded border border-[#3e2a1e]/20">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-[#3e2a1e]">공개 설정 (주소·분야·검색 설명·관련 문서·안내 카드)</summary>
            <div className="space-y-3 px-3 pb-3">
              <label className="block text-sm text-[#3e2a1e]">주소(슬러그) <span className="text-[#9a3b1f]">필수</span>
                <div className="mt-1 flex gap-2"><input className="wk-field font-mono" value={f.slug} onChange={(e) => set('slug', e.target.value)} placeholder="영문 소문자와 - 만" />{f.titleEn && <button type="button" onClick={() => set('slug', slugSuggest(f.titleEn))} className="min-h-11 shrink-0 rounded border border-[#3e2a1e]/40 px-3 text-sm">영문 제목에서 만들기</button>}</div>
                <span className="mt-1 block text-xs text-[#5c4a39]">/wiki/{f.slug || '…'} · 공개 후 바꾸면 옛 주소는 새 주소로 자동 연결돼요</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm text-[#3e2a1e]">유형<select className="wk-field mt-1"><option>용어</option><option>가이드</option><option>비교</option></select></label>
                <label className="text-sm text-[#3e2a1e]">분야 <span className="text-[#9a3b1f]">필수</span><select className="wk-field mt-1" value={f.category} onChange={(e) => set('category', e.target.value)}><option value="" disabled>선택</option>{CATEGORIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
              </div>
              <label className="block text-sm text-[#3e2a1e]">검색 설명 (선택, ≤160 · 비우면 요약을 써요)<input className="wk-field mt-1" maxLength={160} /></label>
              <div className="text-sm text-[#3e2a1e]"><label className="block">관련 문서 (최대 8)<input className="wk-field mt-1" placeholder="문서 이름으로 찾아 추가" defaultValue="" /></label>
                {isNew ? <span className="mt-1 block text-xs text-[#5c4a39]">아직 없음</span> : <label className="mt-2 block text-xs text-[#5c4a39]">피트와 스모키 — 왜 관련인지 한 줄 (선택, 60자)<input className="wk-field mt-1" maxLength={60} value={f.relNote} onChange={(e) => set('relNote', e.target.value)} /></label>}</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm text-[#3e2a1e]">처음이라면 순서 (선택)<input type="number" min={1} className="wk-field mt-1" /></label>
                <label className="text-sm text-[#3e2a1e]">최종 검토일<input type="date" className="wk-field mt-1" defaultValue={isNew ? '' : '2026-12-21'} /></label>
              </div>
              <label className="block text-sm text-[#3e2a1e]">이어서 해 보기
                <select className="wk-field mt-1" defaultValue={isNew ? '' : 'w'}><option value="">없음</option><option value="w">위스키 추천</option><option>칵테일 추천</option><option>테이스팅 노트</option></select>
              </label>
            </div>
          </details>
        </div>
        <div className={`${tab === 'edit' ? 'hidden lg:block' : ''} rounded border border-[#3e2a1e]/15 bg-[#f4f1ea] p-4`}>
          <p className="mb-3 text-xs text-[#5c4a39]">미리보기 · 공개 문서와 같은 틀(제목·요약·관련 문서·안내 카드·출처). 본문 표현은 프로토타입에서 일부만 지원해요.</p>
          <ArticleDocument doc={doc} body={<MiniMarkdown md={f.md} />} preview />
        </div>
      </div>

      {!isNew && (
        <section aria-labelledby="wk-rev" className="mt-6 border-t border-dashed border-[#3e2a1e]/30 pt-4">
          <h2 id="wk-rev" className="text-sm font-semibold text-[#3e2a1e]">공개 이력</h2>
          <ul className="mt-1 text-sm text-[#4a3a2e]">
            <li className="flex flex-wrap items-center gap-x-2">개정판 2 · 12-20 · 운영자 · &ldquo;법적 정의 단락 추가&rdquo; <button type="button" className="min-h-11 px-1 text-[#7a4a1d] underline">보기</button><button type="button" className="min-h-11 px-1 text-[#7a4a1d] underline">초안으로 불러오기</button></li>
            <li className="flex flex-wrap items-center gap-x-2">개정판 1 · 12-18 · 운영자 · &ldquo;첫 공개&rdquo; <button type="button" className="min-h-11 px-1 text-[#7a4a1d] underline">보기</button></li>
          </ul>
        </section>
      )}

      <Dialog open={dialog === 'publish'} onClose={() => setDialog(null)} labelledBy="wk-pub-title">
        <h2 id="wk-pub-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">공개하기</h2>
        <p className="mt-1 text-sm text-[#4a3a2e]">공개하면 지금 초안이 ‘개정판 {nextRev}’이 되고, 공개 화면은 바로 갱신돼요.</p>
        <ul aria-label="공개 전 점검" className="mt-3 space-y-0.5 text-sm">
          {checks.map((c) => <li key={c.label} className={c.ok ? 'text-[#2f5a2f]' : 'font-semibold text-[#9a3b1f]'}>{c.ok ? '✓' : '✗'} {c.label}{c.ok ? '' : ' — 고쳐야 공개할 수 있어요'}</li>)}
        </ul>
        <label className="mt-4 block text-sm text-[#3e2a1e]">변경 사유 (필수)<input className="wk-field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 셰리 종류별 차이 설명 추가" maxLength={300} /></label>
        {!isNew && <PendingLinkHint checked={linkReq} onChange={setLinkReq} />}
        {!canPublish && <p className="mt-3 text-sm text-[#5c4a39]">{checks.every((c) => c.ok) ? '변경 사유를 쓰면 공개할 수 있어요.' : '✗ 표시를 고치면 공개할 수 있어요.'}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setDialog(null)} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">취소</button>
          <button type="button" disabled={!canPublish} onClick={() => { setDialog(null); setResult(`‘개정판 ${nextRev}’ 공개 완료. 공개 화면 갱신됨.${linkReq ? ' 요청 #41은 요청자에게 ‘반영됨’으로 보여요.' : ''}`); }} className="min-h-11 rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">개정판 {nextRev} 공개</button>
        </div>
      </Dialog>

      <Dialog open={dialog === 'archive'} onClose={() => setDialog(null)} labelledBy="wk-arc-title">
        <h2 id="wk-arc-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">이 문서를 보관할까요?</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#4a3a2e]">
          <li>방문자는 이 문서를 볼 수 없게 되고, 주소로 들어오면 &lsquo;문서를 찾을 수 없어요&rsquo; 화면이 나와요.</li>
          <li>구글·네이버 검색 결과에서도 며칠~몇 주에 걸쳐 사라져요.</li>
          <li>내용과 공개 이력은 지워지지 않아요. 다시 공개하려면 초안에서 &lsquo;공개하기&rsquo;를 누르면 돼요.</li>
        </ul>
        <p className="mt-3 rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">이 문서를 관련 문서로 연결한 문서 1개: <a href="#" className="underline">피트와 스모키</a> — 보관하면 그 문서의 연결이 목록에서 빠져요.</p>
        <label className="mt-4 block text-sm text-[#3e2a1e]">보관 사유 (필수)<input data-autofocus className="wk-field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></label>
        {!reason.trim() && <p className="mt-2 text-sm text-[#5c4a39]">보관 사유를 쓰면 보관할 수 있어요.</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setDialog(null)} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">취소</button>
          <button type="button" disabled={!reason.trim()} onClick={() => { setDialog(null); setResult('문서를 보관했어요. 방문자에게는 이제 ‘문서를 찾을 수 없어요’가 보여요.'); }} className="min-h-11 rounded bg-[#9a3b1f] px-4 text-sm font-semibold text-white">보관</button>
        </div>
      </Dialog>
    </AdminPage>
  );
}

/* ── Admin: request list ───────────────────────────────── */
const REQUESTS = [
  { id: 43, slug: 'gin', state: '접수됨', group: 'pending', at: '12-21', summary: '주니퍼 외 보태니컬 설명이 없어요' },
  { id: 42, slug: 'single-malt', state: '접수됨', group: 'pending', at: '12-20', summary: '일본 싱글 몰트 기준도 넣어 주세요' },
  { id: 41, slug: 'sherry-cask', state: '수락 · 반영 대기 3일째', group: 'toApply', at: '12-19', summary: '올로로소와 PX 차이 설명 필요' },
  { id: 38, slug: 'single-malt', state: '반영됨 · 개정판 3', group: 'done', at: '12-15', summary: '숙성 연수 설명 오류' },
  { id: 35, slug: 'blended-whisky', state: '반려', group: 'done', at: '12-10', summary: 'ppm 수치 추가 요청' },
] as const;
const REQUEST_GROUPS = [['pending', '새 요청 2'], ['toApply', '반영 대기 1'], ['done', '처리 완료'], ['all', '전체']] as const;

export function AdminRequestList({ initialGroup = 'pending' }: { initialGroup?: (typeof REQUEST_GROUPS)[number][0] }) {
  const [group, setGroup] = useState(initialGroup);
  const rows = REQUESTS.filter((r) => group === 'all' || r.group === group);
  return (
    <AdminPage active="requests">
      <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">위키 수정 요청</h1>
      <div className="mt-4"><FilterTabs label="처리 상태" value={group} options={REQUEST_GROUPS} onChange={setGroup} /></div>
      {group === 'toApply' && <p className="mt-3 rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">수락했지만 아직 문서에 반영하지 않은 요청이에요. 문서를 공개할 때 &lsquo;반영 대기 요청&rsquo;에서 체크하면 처리 완료로 옮겨져요.</p>}
      <ul className="mt-3">
        {rows.map((r) => (
          <li key={r.id} className="border-b border-[#3e2a1e]/15 py-3 last:border-0">
            <a href="#" className="flex min-h-11 flex-wrap items-center gap-2">
              <span className="text-sm text-[#5c4a39]">#{r.id}</span>
              <span className="font-semibold text-[#3e2a1e] underline underline-offset-4">{article(r.slug).titleKo}</span>
              <span className="wk-chip">{r.state}</span>
              <span className="text-[15px] text-[#4a3a2e]">{r.summary}</span>
              <span className="ml-auto text-xs text-[#5c4a39]">접수 {r.at}</span>
            </a>
          </li>
        ))}
      </ul>
    </AdminPage>
  );
}

/* ── Admin: correction request review ──────────────────── */
const DECISIONS = [['ACCEPTED', '수락'], ['PARTIALLY_ACCEPTED', '일부 수락'], ['REJECTED', '반려'], ['NEEDS_INFO', '추가 정보 요청']] as const;
const DECISION_SEEN: Record<string, string> = {
  ACCEPTED: '요청자에게 ‘수락 · 반영 대기’로 보여요. 문서를 고쳐 공개할 때 이 요청을 체크하면 ‘반영됨’이 돼요.',
  PARTIALLY_ACCEPTED: '요청자에게 ‘일부 수락 · 반영 대기’로 보여요. 받아들이지 않은 부분은 답변에 적어 주세요.',
  REJECTED: '요청자에게 ‘반려’와 답변이 보여요. 요청은 처리 완료로 옮겨져요.',
  NEEDS_INFO: '요청자에게 ‘추가 정보 요청’과 답변이 보이고, 요청자는 한 번 답할 수 있어요.',
};

export function AdminRequestReview() {
  const [decision, setDecision] = useState('');
  const [answer, setAnswer] = useState('');
  const [saved, setSaved] = useState(false);
  const accepted = decision === 'ACCEPTED' || decision === 'PARTIALLY_ACCEPTED';
  return (
    <AdminPage active="requests">
      <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">수정 요청 #41</h1>
      <p className="mt-1 text-sm text-[#4a3a2e]">문서: <a href="#" className="text-[#7a4a1d] underline">셰리 캐스크</a> · 위치: 자세히 · 접수 12-19</p>
      <section aria-labelledby="wk-req" className="mt-4 rounded border border-[#3e2a1e]/20 bg-white/60 p-4">
        <h2 id="wk-req" className="sr-only">요청 내용</h2>
        <dl className="space-y-3">
          <div><dt className="text-sm font-semibold text-[#3e2a1e]">무엇이 잘못됐나요</dt><dd className="mt-0.5 whitespace-pre-wrap text-base">셰리 종류(올로로소, PX)에 따라 향이 많이 다른데 설명이 없어요.</dd></div>
          <div><dt className="text-sm font-semibold text-[#3e2a1e]">제안</dt><dd className="mt-0.5 text-base">올로로소와 페드로 히메네스 차이를 한 줄씩 넣어 주세요.</dd></div>
          <div><dt className="text-sm font-semibold text-[#3e2a1e]">근거 링크</dt><dd className="mt-0.5"><a href="#" className="break-all text-[#7a4a1d] underline">https://example.com/sherry-styles</a> <span className="text-sm text-[#5c4a39]">(새 창으로 열려요 · 서버는 이 주소를 열어 보지 않아요)</span></dd></div>
        </dl>
      </section>
      <p role="note" className="mt-4 rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">요청은 개정판 1을 보고 쓴 거예요. 그 뒤 개정판 2가 공개됐어요. 이미 고쳐졌는지 아래에서 비교해 주세요.</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <section aria-labelledby="wk-old" className="rounded border border-[#3e2a1e]/20 bg-white/60 p-3"><h2 id="wk-old" className="text-xs font-semibold text-[#5c4a39]">요청 당시 (개정판 1) · 자세히</h2><p className="mt-1 text-[15px]">셰리 캐스크는 셰리 와인을 담았던 오크통입니다.</p></section>
        <section aria-labelledby="wk-now" className="rounded border border-[#3e2a1e]/20 bg-white/60 p-3"><h2 id="wk-now" className="text-xs font-semibold text-[#5c4a39]">지금 공개 (개정판 2) · 자세히</h2><p className="mt-1 text-[15px]">셰리 캐스크는 셰리 와인을 담았던 오크통입니다. <mark className="bg-[#e8c88f]/60">말린 과일, 견과류 같은 향으로 표현되곤 합니다.</mark></p><p className="mt-1 text-xs text-[#5c4a39]">강조: 요청 뒤에 추가된 문장</p></section>
      </div>
      <p className="mt-3 text-sm text-[#4a3a2e]">같은 문서에 아직 처리하지 않은 다른 요청이 1건 있어요. <TextLink>#42 함께 보기 →</TextLink></p>
      <fieldset className="mt-5 border-t border-dashed border-[#3e2a1e]/30 pt-4">
        <legend className="text-sm font-semibold text-[#3e2a1e]">결정 <span className="font-normal text-[#5c4a39]">(요청을 읽고 골라 주세요)</span></legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {DECISIONS.map(([v, l]) => (
            <label key={v} className={`flex min-h-11 cursor-pointer items-center rounded border px-3 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#856236] ${decision === v ? 'border-[#2d2017] bg-[#2d2017] text-[#f4f1ea]' : 'border-[#3e2a1e]/30 text-[#3e2a1e]'}`}>
              <input type="radio" name="decision" value={v} checked={decision === v} onChange={() => { setDecision(v); setSaved(false); }} className="sr-only" />{l}
            </label>
          ))}
        </div>
        {decision && <p className="mt-2 text-sm text-[#4a3a2e]">{DECISION_SEEN[decision]}</p>}
        <label className="mt-3 block text-sm text-[#3e2a1e]">사용자에게 보일 답변 (필수)<textarea rows={2} maxLength={1000} className="wk-field mt-1" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="예: 좋은 지적 감사합니다. 셰리 종류별 차이를 문서에 추가할게요." /></label>
        <label className="mt-3 block text-sm text-[#3e2a1e]">내부 메모 (운영자만)<textarea rows={2} maxLength={1000} className="wk-field mt-1" /></label>
        {(!decision || !answer.trim()) && <p className="mt-3 text-sm text-[#5c4a39]">결정과 답변을 채우면 저장할 수 있어요.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!decision || !answer.trim()} onClick={() => setSaved(true)} className="min-h-11 rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">결정 저장</button>
          {accepted && saved && <a href="#" className="inline-flex min-h-11 items-center rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e]">문서 편집 열기 →</a>}
        </div>
        {saved && <p role="status" className="mt-3 rounded bg-[#3e2a1e]/10 p-3 text-sm text-[#3e2a1e]">결정을 저장했어요. {DECISION_SEEN[decision]}</p>}
      </fieldset>
    </AdminPage>
  );
}
