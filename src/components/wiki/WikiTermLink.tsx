"use client";

import { ExternalLink } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { fetchPublishedSlugs, splitMethod, WIKI_TERMS, type WikiTerm } from "@/lib/wiki/terms";

// shortcut: one fetch per page load, a failed list stays empty until reload; fine for links that are only a help.
let slugs: Promise<Set<string>> | null = null;
const EMPTY = new Set<string>();

export function usePublishedSlugs(): ReadonlySet<string> {
  const [set, setSet] = useState<ReadonlySet<string>>(EMPTY);
  useEffect(() => {
    let live = true;
    (slugs ??= fetchPublishedSlugs(fetch, process.env.NEXT_PUBLIC_API_BASE_URL || "")).then((s) => { if (live) setSet(s); });
    return () => { live = false; };
  }, []);
  return set;
}

// The recommendation result and a note being written live in client state, so the wiki opens in a new tab.
const tab = { target: "_blank", rel: "noopener" } as const;

/** Small "뜻" pill after a label ("?" read as "value uncertain" next to reference badges); nothing until published. */
export function WikiTermLink({ term, label }: { term: WikiTerm; label: string }) {
  const slug = WIKI_TERMS[term];
  if (!usePublishedSlugs().has(slug)) return null;
  return (
    <a href={`/wiki/${slug}`} {...tab} aria-label={`${label} 뜻 위키에서 보기 (새 창)`} title={`${label} 뜻 보기 (새 창)`}
      className="-my-1.5 ml-1 inline-flex h-6 shrink-0 items-center justify-center rounded-full border border-[#4a3728]/50 px-2 align-middle text-[11px] font-bold text-[#4a3728] hover:bg-[#4a3728]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2d2017]">뜻</a>
  );
}

/** Text link (e.g. "쓰는 법") to a term; nothing until published. */
export function WikiTextLink({ term, children, className = "" }: { term: WikiTerm; children: ReactNode; className?: string }) {
  const slug = WIKI_TERMS[term];
  if (!usePublishedSlugs().has(slug)) return null;
  return (
    <a href={`/wiki/${slug}`} {...tab} className={`underline underline-offset-2 hover:text-[#8a5a2b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2d2017] ${className}`}>
      {children}<ExternalLink aria-hidden className="ml-0.5 inline h-3 w-3" /><span className="sr-only"> (새 창)</span>
    </a>
  );
}

/** Cocktail method step with shake/stir words linked when their article is published. */
export function MethodStepText({ text }: { text: string }) {
  const published = usePublishedSlugs();
  return <>{splitMethod(text, published).map((p, i) => typeof p === "string" ? p
    : <a key={i} href={`/wiki/${p.slug}`} {...tab} className="-my-1 py-1 underline decoration-[#8a5a2b] decoration-dotted decoration-2 underline-offset-2 hover:text-[#8a5a2b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2d2017]">{p.word}<ExternalLink aria-hidden className="ml-0.5 inline h-3 w-3" /><span className="sr-only"> (뜻 보기, 새 창)</span></a>)}</>;
}
