import Link from "next/link";
import type { ReactNode } from "react";
import type { WikiCategory, WikiSummary } from "@/server/wiki";

export const TYPE_LABEL = { TERM: "용어", GUIDE: "가이드", COMPARISON: "비교" } as const;

/** search=false on screens that already have their own big search box (home, search). */
export function WikiHeader({ search = true }: { search?: boolean }) {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-[#1a110d]/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-4 md:h-16 md:px-6">
        <Link href="/wiki" className="whitespace-nowrap font-serif text-white/90">
          {/* Below sm only "위키": with 검색 the four service links need the room (320px). */}
          <span className="hidden text-[#c9a46a] sm:inline">데일리 바텐더 </span><span className="text-[#c9a46a] sm:text-white/70">위키</span>
        </Link>
        {search && (
          <form role="search" action="/wiki/search" className="ml-auto hidden flex-1 justify-end md:flex">
            <label htmlFor="wk-head-q" className="sr-only">위키 검색</label>
            <input id="wk-head-q" name="q" maxLength={50} placeholder="용어 검색"
              className="w-full max-w-xs rounded border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white placeholder:text-white/50" />
          </form>
        )}
        <nav aria-label="서비스" className="ml-auto flex items-center gap-3 whitespace-nowrap text-sm text-white/75 sm:gap-4 md:ml-4">
          {search && <Link href="/wiki/search" className="flex min-h-11 items-center hover:text-white md:hidden">검색</Link>}
          <Link href="/main" className="flex min-h-11 items-center hover:text-white">메인</Link>
          <Link href="/mood/verified" className="flex min-h-11 items-center hover:text-white">위스키 추천</Link>
          <Link href="/cocktail" className="flex min-h-11 items-center hover:text-white">칵테일 추천</Link>
        </nav>
      </div>
    </header>
  );
}

export function SkipLink() {
  // focus-visible, not focus: after a click navigation Next.js focuses the new page's first element, which is this link.
  return (
    <a href="#wk-main" className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-2 focus-visible:top-2 focus-visible:z-20 focus-visible:bg-white focus-visible:px-3 focus-visible:py-2 focus-visible:text-black">
      본문으로
    </a>
  );
}

export function Paper({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`wk-paper ${className}`}>
      <div className="wk-paper-edge" aria-hidden="true" />
      {children}
      <div className="wk-paper-edge" aria-hidden="true" />
    </div>
  );
}

export function TextLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return <Link href={href} className={`inline-flex min-h-6 min-w-6 items-center text-[#7a4a1d] underline underline-offset-4 ${className}`}>{children}</Link>;
}

export function SearchBox({ id, placeholder = "용어 검색" }: { id: string; placeholder?: string }) {
  return (
    <form role="search" action="/wiki/search" className="flex gap-2">
      <label htmlFor={id} className="sr-only">위키 검색</label>
      <input id={id} name="q" maxLength={50} required className="wk-field" placeholder={placeholder} />
      <button className="min-h-11 shrink-0 rounded bg-[#2d2017] px-5 text-sm font-semibold text-[#f4f1ea]">찾기</button>
    </form>
  );
}

export function CategoryChips({ categories, current }: { categories: Pick<WikiCategory, "code" | "name">[]; current?: string }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {categories.map((c) => (
        <li key={c.code}>
          <Link href={`/wiki/category/${c.code}`} aria-current={c.code === current ? "page" : undefined} className="wk-chip min-h-11">{c.name}</Link>
        </li>
      ))}
    </ul>
  );
}

export function ArticleRow({ a, hit }: { a: WikiSummary; hit?: string }) {
  return (
    <li className="border-b border-[#3e2a1e]/15 py-4 last:border-0">
      <Link href={`/wiki/${a.slug}`} className="group block">
        <span className="wk-serif text-lg font-bold text-[#3e2a1e] group-hover:underline">{a.titleKo}</span>
        {a.titleEn && <span className="ml-2 text-sm text-[#5c4a39]">{a.titleEn}</span>}
        <span className="ml-2 text-xs text-[#5c4a39]">· {a.category.name} · {TYPE_LABEL[a.type]}</span>
        <p className="mt-1 text-[15px] leading-relaxed text-[#2c2c2c]">{a.summary}</p>
        {hit && <p className="mt-1 text-xs text-[#7a4a1d]">{hit}</p>}
      </Link>
    </li>
  );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="현재 위치" className="text-sm text-[#5c4a39]">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={i} aria-current={it.href ? undefined : "page"}>
            {it.href ? <><Link href={it.href} className="inline-flex min-h-6 items-center hover:underline">{it.label}</Link> ›</> : it.label}
          </li>
        ))}
      </ol>
    </nav>
  );
}
