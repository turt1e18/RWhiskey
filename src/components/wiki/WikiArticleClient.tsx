"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { rememberPath } from "@/lib/loginRedirect";
import { useDialogFocus } from "@/lib/useDialogFocus";
import type { TocItem } from "./WikiMarkdown";

/** Right-hand table of contents: the heading in view gets aria-current="location" (design F-5). */
export function WikiToc({ toc, slug }: { toc: TocItem[]; slug: string }) {
  const [active, setActive] = useState(toc[0]?.id);
  useEffect(() => {
    const els = toc.map((t) => document.getElementById(t.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver((entries) => {
      const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setActive(top.target.id);
    }, { rootMargin: "-80px 0px -60% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [toc]);
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-24 text-[15px]">
        {toc.length > 0 && (
          <nav aria-label="목차">
            <p className="mb-2 text-sm text-white/75">목차</p>
            <ol className="border-l border-white/25 pl-3">
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} onClick={() => setActive(t.id)} aria-current={active === t.id ? "location" : undefined}
                    className={`flex min-h-8 items-center ${active === t.id ? "font-semibold text-[#e8c88f]" : "text-white/80 hover:text-white"}`}>{t.label}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <CorrectionButton slug={slug} className="mt-6 min-h-11 text-left text-white/80 underline underline-offset-4 hover:text-white" label="정보 수정 요청" />
      </div>
    </aside>
  );
}

/**
 * Same action in the sidebar and at the end of the article (design F-6): signed in → request form,
 * signed out → explain first, then log in and land on the form.
 */
export function CorrectionButton({ slug, className, label = "이 문서의 정보 수정 요청" }: { slug: string; className: string; label?: string }) {
  const { isAuthenticated, isInitialized } = useAuthStore();
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const operator = useIsOperator();
  const target = `/contribute/wiki/${slug}`;
  if (operator) return null; // operators edit the document itself (OperatorEditLink)
  return (
    <>
      <button type="button" className={className} onClick={() => (isAuthenticated || !isInitialized ? router.push(target) : setAsk(true))}>{label}</button>
      {ask && <LoginFirst target={target} onClose={() => setAsk(false)} />}
    </>
  );
}

/** Operator-only shortcuts; the BE checks the operator on every /api/admin call, so a wrongly shown link opens nothing. */
function useIsOperator() {
  const { user, isInitialized } = useAuthStore();
  return isInitialized && !!user?.operator;
}

const OP_CHIP = "inline-flex min-h-11 items-center gap-1.5 rounded border border-dashed border-[#7a4a1d]/70 px-3 text-sm font-semibold text-[#7a4a1d] hover:bg-[#7a4a1d]/5";
const OpTag = () => <span className="text-[13px] font-normal text-[#5c4a39]">[운영자]</span>;

/** The public API carries no id, so the admin list resolves the slug and opens the editor. */
export function OperatorEditLink({ slug }: { slug: string }) {
  if (!useIsOperator()) return null;
  return <p className="mt-3"><Link href={`/admin/wiki?q=${encodeURIComponent(slug)}`} className={OP_CHIP}><OpTag />이 문서 편집 →</Link></p>;
}

export function OperatorHomeLinks() {
  if (!useIsOperator()) return null;
  return (
    // One tag for both links keeps them on one line at 320px, so the search box stays above the fold.
    <div role="group" aria-label="운영자 바로가기" className="mb-5 flex flex-wrap items-center gap-2">
      <OpTag />
      <Link href="/admin/wiki/new" className={OP_CHIP}>새 문서 쓰기</Link>
      <Link href="/admin/wiki" className={OP_CHIP}>문서 관리</Link>
    </div>
  );
}

function LoginFirst({ target, onClose }: { target: string; onClose: () => void }) {
  const router = useRouter();
  const ref = useDialogFocus<HTMLDivElement>(true, onClose);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="wk-login-title" aria-describedby="wk-login-desc" className="wk-paper w-[min(30rem,100%)] p-6 text-[#2c2c2c]">
        <h2 id="wk-login-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">로그인하면 수정 요청을 보낼 수 있어요</h2>
        <p id="wk-login-desc" className="mt-2 text-[15px]">로그인한 뒤 이 문서의 수정 요청 화면으로 바로 이어져요.</p>
        <p className="mt-1 text-sm text-[#5c4a39]">닫으면 지금 보던 자리에 그대로 있어요. 문서는 운영자가 확인한 뒤에 바뀌어요.</p>
        {/* The main action comes first in the DOM so the dialog opens on it (design F-7 P2); row-reverse keeps it on the right. */}
        <div className="mt-5 flex flex-row-reverse justify-start gap-2">
          <button type="button" onClick={() => { rememberPath(target); router.push("/login"); }}
            className="min-h-11 rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">로그인하고 계속</button>
          <button type="button" onClick={onClose} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">닫기</button>
        </div>
      </div>
    </div>
  );
}
