"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiResponseError } from "@/api/apiClient";
import { authApi } from "@/api/whiskeyApi";
import { wikiRequestApi } from "@/api/wikiRequestApi";
import { Paper } from "@/components/wiki/WikiChrome";
import type { TocItem } from "@/components/wiki/WikiMarkdown";
import { rememberPath } from "@/lib/loginRedirect";
import {
  chars, emptyRequest, forgetRequest, keepRequest, keptRequest, LIMIT, PROBLEM_MIN, requestFailure, requestIssues, toInput,
  type Failure, type RequestForm as Form,
} from "@/lib/wiki/memberRequest";
import { useAuthStore } from "@/store/authStore";

const label = "block text-sm font-semibold text-[#3e2a1e]";
const opt = <span className="font-normal text-[#5c4a39]">(선택)</span>;
const MINE = "/contribute/mine?tab=wiki";

/** Design F-6: only "무엇이 잘못됐나요?" is required and comes first; everything the member writes is sent as plain text. */
export default function RequestForm({ slug, titleKo, sections }: { slug: string; titleKo: string; sections: TocItem[] }) {
  const router = useRouter();
  const { isAuthenticated, isInitialized } = useAuthStore();
  const here = `/contribute/wiki/${slug}`;
  const [f, setF] = useState<Form>(emptyRequest);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<Failure | null>(null);
  const [sent, setSent] = useState(false);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const issues = requestIssues(f);
  const blocked = Object.keys(issues).length > 0;
  const dirty = !sent && Object.values(f).some((v) => v.trim());
  const set = (k: keyof Form, v: string) => { setF((x) => ({ ...x, [k]: v })); if (fail?.field === k) setFail(null); };

  useEffect(() => {
    const k = keptRequest(sessionStorage, slug);
    if (k) { setF(k); setRestored(true); }
  }, [slug]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => { if (sent) doneRef.current?.focus(); }, [sent]);

  const submit = async () => {
    setBusy(true); setFail(null);
    try {
      await wikiRequestApi.submit(toInput(slug, f));
      forgetRequest(sessionStorage, slug); setSent(true);
    } catch (e) {
      let r = requestFailure(e);
      if (r.csrf) {
        // GET /api/auth/me hands out a new security cookie and tells whether the session survived.
        const m = await authApi.me().catch(() => null);
        if (!m) r = { message: "보안 확인 정보를 새로 받지 못했어요. 쓴 내용은 그대로 있어요. 연결을 확인하고 잠시 뒤 다시 눌러 주세요." };
        else if (!m.authenticated) r = requestFailure(new ApiResponseError(401, {}, ""));
      }
      if (r.authLost || r.keep) keepRequest(sessionStorage, slug, f);
      setFail(r);
      if (r.field) document.getElementById(`wr-${r.field}`)?.focus();
    } finally { setBusy(false); }
  };

  const err = (k: keyof Form) => (fail?.field === k ? fail.message : k === "problem" ? undefined : issues[k]);
  const describedBy = (k: keyof Form, help?: string) => [help, err(k) ? `wr-${k}-err` : ""].filter(Boolean).join(" ") || undefined;
  const ErrLine = ({ k }: { k: keyof Form }) => (err(k) ? <p id={`wr-${k}-err`} className="mt-1 text-sm text-[#9a3b1f]">{err(k)}</p> : null);
  const detailsOpen = !!(f.currentText || f.suggestion || f.sourceUrl || (fail?.field && fail.field !== "problem" && fail.field !== "sectionAnchor"));

  return (
    <div className="wk-wood min-h-screen px-3 pb-12 pt-6 sm:px-6">
      <main id="wk-main" className="mx-auto max-w-[36rem]">
        <Link href={`/wiki/${slug}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-white/85 hover:text-white">← {titleKo}</Link>
        <Paper className="mt-3">
          <div className="px-5 py-6 sm:px-8">
            {sent ? (
              <>
                <h1 ref={doneRef} tabIndex={-1} className="wk-serif text-xl font-bold text-[#3e2a1e] outline-none">수정 요청을 보냈어요</h1>
                <p className="mt-3 text-[15px] text-[#2c2c2c]">운영자가 확인한 뒤 반영 여부를 알려 드려요. 문서는 바로 바뀌지 않아요.</p>
                <p className="mt-1 text-sm text-[#5c4a39]">처리 상태와 운영자 답변은 ‘내가 알려준 정보’의 ‘위키 수정 요청’ 탭에서 볼 수 있어요.</p>
                <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                  <Link href={MINE} className="inline-flex min-h-11 items-center justify-center rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">내 요청 확인</Link>
                  <Link href={`/wiki/${slug}`} className="inline-flex min-h-11 items-center justify-center rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e]">문서로 돌아가기</Link>
                </div>
              </>
            ) : (
              <>
                <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">정보 수정 요청</h1>
                <p className="mt-1 text-sm text-[#4a3a2e]">대상 문서: <strong>{titleKo}</strong></p>
                {!isInitialized ? <p role="status" className="mt-4 text-sm">불러오는 중…</p> : !isAuthenticated ? (
                  <div className="mt-4 text-[15px]">
                    <p>로그인하면 이 문서의 수정 요청을 보낼 수 있어요. 로그인한 뒤 이 화면으로 바로 돌아와요.</p>
                    {restored && <p className="mt-1 text-sm text-[#5c4a39]">쓰던 내용은 이 브라우저에 보관되어 있어요.</p>}
                    <button type="button" onClick={() => { rememberPath(here); router.push("/login"); }}
                      className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]">로그인하고 계속</button>
                  </div>
                ) : (
                  <form className="mt-5 space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); if (busy) return; if (blocked) { const k = Object.keys(issues)[0]; const el = document.getElementById(`wr-${k}`); el?.closest("details")?.setAttribute("open", ""); el?.focus(); return; } void submit(); }}>
                    <p className="text-sm text-[#4a3a2e]">근거 자료가 없어도 보낼 수 있어요. 운영자가 확인한 뒤 반영 여부를 알려 드려요. 문서는 바로 바뀌지 않아요.</p>
                    {restored && (
                      <p role="status" className="rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">보관해 둔 내용을 채워 두었어요.
                        <button type="button" onClick={() => { forgetRequest(sessionStorage, slug); setF(emptyRequest()); setRestored(false); }} className="ml-1 min-h-11 px-1 underline">지우고 새로 쓰기</button></p>
                    )}
                    <div>
                      <label htmlFor="wr-problem" className={label}>무엇이 잘못됐나요? <span className="font-normal text-[#9a3b1f]">(필수)</span></label>
                      <textarea id="wr-problem" rows={5} aria-required="true" className="wk-field mt-1" value={f.problem} onChange={(e) => set("problem", e.target.value)}
                        aria-invalid={fail?.field === "problem"} aria-describedby={describedBy("problem", "wr-problem-help")}
                        placeholder="예: 스카치 위스키 최소 숙성 기간이 2년으로 적혀 있는데, 영국 법령에는 최소 3년이에요." />
                      <p id="wr-problem-help" className="mt-1 text-xs text-[#5c4a39]">{PROBLEM_MIN}자 이상 · {chars(f.problem).toLocaleString()}/{LIMIT.problem.toLocaleString()} · 개인정보 보호를 위해 이메일·전화번호는 적지 말아 주세요</p>
                      <ErrLine k="problem" />
                    </div>
                    <div>
                      <label htmlFor="wr-sectionAnchor" className={label}>어느 부분인가요? {opt}</label>
                      <select id="wr-sectionAnchor" className="wk-field mt-1" value={f.sectionAnchor} onChange={(e) => set("sectionAnchor", e.target.value)} aria-describedby={describedBy("sectionAnchor")}>
                        <option value="">문서 전체</option>
                        {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                      <ErrLine k="sectionAnchor" />
                    </div>
                    <details open={detailsOpen} className="wk-toc rounded border border-[#3e2a1e]/20">
                      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-[#3e2a1e]">자세히 쓰기 {opt} <span className="ml-1 font-normal text-[#5c4a39]">지금 적힌 내용 · 고칠 내용 · 근거 링크</span></summary>
                      <div className="space-y-4 px-3 pb-3">
                        <div>
                          <label htmlFor="wr-currentText" className={label}>지금 적힌 내용 {opt}</label>
                          <textarea id="wr-currentText" rows={3} className="wk-field mt-1" value={f.currentText} onChange={(e) => set("currentText", e.target.value)}
                            placeholder="문서에서 문장을 복사해 붙여 넣어 주세요" aria-invalid={!!err("currentText")} aria-describedby={describedBy("currentText", "wr-currentText-help")} />
                          <p id="wr-currentText-help" className="mt-1 text-xs text-[#5c4a39]">{chars(f.currentText).toLocaleString()}/{LIMIT.currentText.toLocaleString()}</p>
                          <ErrLine k="currentText" />
                        </div>
                        <div>
                          <label htmlFor="wr-suggestion" className={label}>이렇게 고치면 좋겠어요 {opt}</label>
                          <textarea id="wr-suggestion" rows={4} className="wk-field mt-1" value={f.suggestion} onChange={(e) => set("suggestion", e.target.value)}
                            aria-invalid={!!err("suggestion")} aria-describedby={describedBy("suggestion", "wr-suggestion-help")} />
                          <p id="wr-suggestion-help" className="mt-1 text-xs text-[#5c4a39]">{chars(f.suggestion).toLocaleString()}/{LIMIT.suggestion.toLocaleString()}</p>
                          <ErrLine k="suggestion" />
                        </div>
                        <div>
                          <label htmlFor="wr-sourceUrl" className={label}>근거 자료 링크 {opt}</label>
                          <input id="wr-sourceUrl" type="url" inputMode="url" className="wk-field mt-1" value={f.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)}
                            placeholder="https://" aria-invalid={!!err("sourceUrl")} aria-describedby={describedBy("sourceUrl", "wr-sourceUrl-help")} />
                          <p id="wr-sourceUrl-help" className="mt-1 text-xs text-[#5c4a39]">법령·협회·생산자 자료처럼 확인할 수 있는 곳이면 좋아요</p>
                          <ErrLine k="sourceUrl" />
                        </div>
                      </div>
                    </details>
                    {fail && !fail.field && (
                      <div role="alert" className="rounded border border-[#9a3b1f]/40 bg-[#9a3b1f]/5 p-3 text-sm text-[#5a2418]">
                        <p>{fail.message}</p>
                        {fail.pending && <Link href={MINE} className="mt-1 inline-flex min-h-11 items-center font-semibold underline">내 요청 확인하기</Link>}
                        {fail.authLost && <button type="button" onClick={() => { rememberPath(here); router.push("/login"); }} className="mt-2 inline-flex min-h-11 items-center rounded bg-[#2d2017] px-3 font-semibold text-[#f4f1ea]">다시 로그인</button>}
                      </div>
                    )}
                    <div>
                      {blocked && <p id="wr-why" className="mb-2 text-sm text-[#5c4a39]">{issues.problem ?? "위 빨간 안내를 고치면 보낼 수 있어요."}</p>}
                      {/* aria-disabled (not disabled) keeps the button focusable so keyboard and screen-reader users hear why; pressing it goes to the first field to fix. */}
                      <button type="submit" disabled={busy} aria-disabled={blocked} aria-describedby={blocked ? "wr-why" : undefined}
                        className={`inline-flex min-h-11 w-full items-center justify-center rounded px-4 text-sm font-semibold text-[#f4f1ea] ${blocked ? "bg-[#7d7268]" : "bg-[#2d2017]"}`}>{busy ? "보내는 중…" : "보내기"}</button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>
        </Paper>
      </main>
    </div>
  );
}
