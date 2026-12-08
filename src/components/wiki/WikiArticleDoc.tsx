import Link from "next/link";
import type { ReactNode } from "react";
import type { WikiArticle } from "@/server/wiki";
import { day, SERVICE_NOTE } from "@/lib/wiki/format";
import { Breadcrumb, TextLink, TYPE_LABEL } from "./WikiChrome";
import { CorrectionButton, OperatorEditLink } from "./WikiArticleClient";
import type { TocItem } from "./WikiMarkdown";
import { WikiFigure } from "./WikiFigure";
import { visibleFigures } from "@/lib/wiki/figures";

export const SOURCE_KIND: Record<string, string> = { LAW: "법령", ASSOCIATION: "협회", PRODUCER: "생산자", ACADEMIC: "학술", MEDIA: "언론" };
export const CTA: Record<string, { href: string; label: string }> = {
  WHISKY_RECOMMEND: { href: "/main", label: "위스키 주문서 열기 →" },
  COCKTAIL_RECOMMEND: { href: "/cocktail", label: "칵테일 주문서 열기 →" },
  TASTING_NOTE: { href: "/notes/new", label: "테이스팅 노트 쓰기 →" },
};

/** What the article view needs; the admin preview fills it from a draft, so publish-only fields may be missing. */
export type WikiDocData = Omit<WikiArticle, "kind" | "updatedAt" | "firstPublishedAt" | "revisionNo"> & { firstPublishedAt?: string; revisionNo?: number };

/**
 * The article body shared by the public page and the admin preview (design F-7: the preview uses the same component).
 * preview hides the correction button and marks unpublished dates.
 */
export function WikiArticleDoc({ a, body, toc, preview = false }: { a: WikiDocData; body: ReactNode; toc: TocItem[]; preview?: boolean }) {
  const cta = a.cta && CTA[a.cta.code];
  const summaryFigure = visibleFigures(a.figures).find((f) => f.section === "summary");
  return (
    <article className="px-5 py-7 sm:px-10 sm:py-10">
      <Breadcrumb items={[{ label: "위키", href: "/wiki" }, { label: a.category.name || "분야 없음", href: `/wiki/category/${a.category.code}` }, { label: a.titleKo }]} />
      <p className="mt-4 text-xs font-semibold tracking-widest text-[#7a5a30]">{TYPE_LABEL[a.type]}</p>
      <h1 className="wk-serif mt-1 text-3xl font-bold leading-tight text-[#3e2a1e] sm:text-4xl">{a.titleKo || "제목 없음"}</h1>
      {(a.titleEn || a.aliases.length > 0) && (
        <p className="mt-2 text-sm text-[#5c4a39]">{[a.titleEn, a.aliases.length ? `다른 표기: ${a.aliases.join(", ")}` : ""].filter(Boolean).join(" · ")}</p>
      )}
      <p className="mt-1 text-sm text-[#5c4a39]">{a.reviewedAt ? `최종 검토 ${day(a.reviewedAt)} · ` : ""}출처 {a.sources.length}건</p>
      {!preview && <OperatorEditLink slug={a.slug} />}
      <div className="wk-prose mt-6 rounded border border-[#3e2a1e]/20 bg-white/70 px-4 py-3 text-[#2c2c2c]">
        <span className="mb-1 block text-xs font-semibold tracking-widest text-[#7a5a30]">요약</span>
        {a.summary}
      </div>
      {summaryFigure && <div className="wk-prose mt-5"><WikiFigure f={summaryFigure} eager /></div>}
      {toc.length > 0 && (
        <details className="wk-toc mt-6 rounded border border-[#3e2a1e]/20 bg-white/50 lg:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-[#3e2a1e]">목차</summary>
          <ol className="space-y-1 px-6 pb-3 text-sm">
            {toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="inline-flex min-h-11 items-center text-[#7a4a1d]">{t.label}</a></li>)}
          </ol>
        </details>
      )}

      {body}

      {a.related.length > 0 && (
        <section aria-labelledby="wk-related" className="mt-10">
          <h2 id="wk-related" className="wk-serif border-b border-[#3e2a1e]/20 pb-1 text-lg font-bold text-[#3e2a1e]">관련 문서</h2>
          <ul className="mt-2">
            {a.related.map((r) => (
              <li key={r.slug} className="py-1">
                <TextLink href={`/wiki/${r.slug}`}>{r.titleKo}</TextLink>
                <span className="ml-1 text-sm text-[#5c4a39]">— {r.note || TYPE_LABEL[r.type]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {cta && a.cta && (
        <aside aria-labelledby="wk-cta" className="wk-order-card mt-10 p-5">
          <p className="text-xs font-semibold tracking-widest text-[#7a5a30]">데일리 바텐더 주문서</p>
          <h2 id="wk-cta" className="wk-serif mt-1 text-lg font-bold text-[#3e2a1e]">이어서 해 보기</h2>
          <p className="mt-1 text-[15px] text-[#4a3a2e]">{a.cta.text}</p>
          <Link href={cta.href} className="mt-3 inline-flex min-h-11 items-center rounded bg-[#2d2017] px-5 text-sm font-semibold text-[#f4f1ea]">{cta.label}</Link>
        </aside>
      )}

      <section aria-labelledby="wk-sources" className="mt-10">
        <h2 id="wk-sources" className="wk-serif border-b border-[#3e2a1e]/20 pb-1 text-lg font-bold text-[#3e2a1e]">참고 자료</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[#4a3a2e]">
          {a.sources.map((s, i) => (
            <li key={i} id={`src-${i + 1}`} className="wk-source">
              {[s.title, s.publisher, s.kind && SOURCE_KIND[s.kind], s.checkedAt && `${day(s.checkedAt)} 확인`].filter(Boolean).join(" · ")}
              {s.url && <> <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[#7a4a1d] underline">원문<span className="sr-only">(새 창)</span></a></>}
            </li>
          ))}
        </ol>
      </section>

      <footer className="mt-10 border-t border-dashed border-[#3e2a1e]/30 pt-5 text-xs text-[#5c4a39]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p>{a.firstPublishedAt ? `처음 공개 ${day(a.firstPublishedAt)} · ` : "아직 공개 전 · "}개정판 {a.revisionNo ?? "—"}</p>
          {!preview && <CorrectionButton slug={a.slug} className="min-h-11 rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e] hover:bg-[#3e2a1e]/5" />}
        </div>
        <p className="mt-4 text-sm">{SERVICE_NOTE}</p>
      </footer>
    </article>
  );
}
