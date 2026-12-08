"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ApiResponseError } from "@/api/apiClient";
import { authApi } from "@/api/whiskeyApi";
import { wikiAdminApi, type AdminRequest, type Decision } from "@/api/wikiAdminApi";
import { rememberPath } from "@/lib/loginRedirect";
import { CSRF_NOT_REFRESHED, errorText, isCsrfExpired } from "@/lib/wiki/editor";
import { day } from "@/lib/wiki/format";
import { DECISION_SEEN, DECISIONS, isOpen, requestLabel, sectionOf } from "@/lib/wiki/requests";
import { AdminWikiPage, btnPrimary, useOperatorLoad } from "../../_wiki/shell";

/**
 * Design F-7 요청 검토. Everything the requester wrote is rendered as plain text (never Markdown or HTML: I-2 / T-XSS-3).
 * The decision starts unselected and needs a reply before it can be saved.
 */
export default function AdminWikiRequestPage() {
  const { id } = useParams<{ id: string }>();
  const rid = Number(id);
  const { data: r, setData, state } = useOperatorLoad(() => wikiAdminApi.request(Number.isSafeInteger(rid) && rid > 0 ? rid : -1), [rid]);
  return (
    <AdminWikiPage active="wikiRequests" state={state}>
      {r && <Review r={r} onSaved={setData} />}
    </AdminWikiPage>
  );
}

function Revision({ title, text }: { title: string; text: string }) {
  return (
    <section className="min-w-0 rounded border border-[#3e2a1e]/20 bg-white/60 p-3">
      <h2 className="text-xs font-semibold text-[#5c4a39]">{title}</h2>
      {/* Long sections scroll: focusable so keyboard users can scroll them too (axe scrollable-region-focusable). */}
      <p tabIndex={0} role="region" aria-label={title} className="mt-1 max-h-80 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[13px] text-[#2c2c2c] focus:outline focus:outline-2 focus:outline-[#856236]">{text}</p>
    </section>
  );
}

type Kept = { decision: Decision | ""; reply: string; note: string };
const keepKey = (id: number) => `rw-wiki-admin-decide:${id}`;
/** What the operator typed, kept in this browser when the session ends mid-save (like the editor's stash). */
function kept(id: number): Kept | null {
  try { const v = JSON.parse(sessionStorage.getItem(keepKey(id)) ?? "null"); return v && typeof v.reply === "string" ? v : null; } catch { return null; }
}
const forget = (id: number) => { try { sessionStorage.removeItem(keepKey(id)); } catch { /* storage blocked */ } };

function Review({ r, onSaved }: { r: AdminRequest; onSaved: (r: AdminRequest) => void }) {
  const [restored, setRestored] = useState(() => (isOpen(r.status) ? kept(r.id) : null));
  const [decision, setDecision] = useState<Decision | "">(restored?.decision ?? "");
  const [reply, setReply] = useState(restored?.reply ?? "");
  const [note, setNote] = useState(restored?.note ?? r.internalNote ?? "");
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const open = isOpen(r.status);
  const accepted = r.status === "ACCEPTED" || r.status === "PARTIALLY_ACCEPTED";
  const base = r.baseRevision ? sectionOf(r.baseRevision.bodyMd, r.sectionAnchor) : null;
  const now = r.currentRevision ? sectionOf(r.currentRevision.bodyMd, r.sectionAnchor) : null;
  const where = r.sectionAnchor ? `‘${r.sectionAnchor.replace(/-/g, " ")}’ 부분` : "문서 전체";

  const save = async () => {
    if (!decision) return;
    setBusy(true); setErr("");
    try {
      const next = await wikiAdminApi.decide(r.id, { version: r.version, decision, publicReply: reply.trim(), internalNote: note.trim() });
      forget(r.id); onSaved(next); setDone(`결정을 저장했어요. ${DECISION_SEEN[decision]}`);
    } catch (e) {
      const keep = () => { try { sessionStorage.setItem(keepKey(r.id), JSON.stringify({ decision, reply, note })); } catch { /* storage blocked */ } setLost(true); };
      if (e instanceof ApiResponseError && e.status === 401) keep();
      else if (isCsrfExpired(e)) { const m = await authApi.me().catch(() => null); if (!m) setErr(CSRF_NOT_REFRESHED); else if (!m.authenticated) keep(); else setErr(errorText(e)); }
      else setErr(errorText(e));
    } finally { setBusy(false); }
  };

  return (
    <>
      <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">수정 요청 #{r.id} <span className="wk-chip align-middle text-sm font-normal">{requestLabel(r.status, r.appliedRevisionNo)}</span></h1>
      <p className="mt-1 text-sm text-[#4a3a2e]">
        문서: <Link href={`/admin/wiki/${r.article.id}`} className="text-[#7a4a1d] underline">{r.article.titleKo}</Link>
        {r.articleStatus !== "PUBLISHED" && " (지금 공개 중 아님)"} · 위치: {where} · 접수 {day(r.createdAt)}{r.decidedAt ? ` · 결정 ${day(r.decidedAt)}` : ""}
      </p>

      <section aria-labelledby="wk-req" className="mt-4 rounded border border-[#3e2a1e]/20 bg-white/60 p-4">
        <h2 id="wk-req" className="sr-only">요청 내용</h2>
        <dl className="space-y-3">
          <div><dt className="text-sm font-semibold text-[#3e2a1e]">무엇이 잘못됐나요</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-base">{r.problem}</dd></div>
          {r.currentText && <div><dt className="text-sm font-semibold text-[#3e2a1e]">요청자가 가리킨 문장</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-base">{r.currentText}</dd></div>}
          {r.suggestion && <div><dt className="text-sm font-semibold text-[#3e2a1e]">제안</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-base">{r.suggestion}</dd></div>}
          {r.sourceUrl && (
            <div><dt className="text-sm font-semibold text-[#3e2a1e]">근거 링크</dt>
              <dd className="mt-0.5"><a href={r.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[#7a4a1d] underline">{r.sourceUrl}<span className="sr-only">(새 창)</span></a>
                <span className="ml-1 text-sm text-[#5c4a39]">(새 창으로 열려요 · 서버는 이 주소를 열어 보지 않아요)</span></dd></div>
          )}
          {r.infoReply && <div><dt className="text-sm font-semibold text-[#3e2a1e]">요청자의 추가 답변</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-base">{r.infoReply}</dd></div>}
        </dl>
      </section>

      {r.changedSinceRequest && r.baseRevision && r.currentRevision && (
        <p role="note" className="mt-4 rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">요청은 개정판 {r.baseRevision.revNo}을 보고 쓴 거예요. 그 뒤 개정판 {r.currentRevision.revNo}까지 공개됐어요.{open ? " 이미 고쳐졌는지 아래에서 비교해 주세요." : ""}</p>
      )}
      {base && (
        <div className={`mt-3 grid gap-4 ${now ? "md:grid-cols-2" : ""}`}>
          <Revision title={`요청 당시 (개정판 ${r.baseRevision!.revNo}) · ${base.found ? where : "본문 전체(소제목을 찾지 못함)"}`} text={base.text} />
          {now && <Revision title={`${r.articleStatus === "PUBLISHED" ? "지금 공개" : "최신 개정판 · 공개 중 아님"} (개정판 ${r.currentRevision!.revNo}) · ${now.found ? where : "본문 전체(소제목을 찾지 못함)"}`} text={now.text} />}
        </div>
      )}
      {r.otherOpen.length > 0 && (
        <p className="mt-3 text-sm text-[#4a3a2e]">같은 문서에 아직 처리하지 않은 다른 요청이 {r.otherOpen.length}건 있어요. {r.otherOpen.map((o) => (
          <Link key={o.id} href={`/admin/wiki-requests/${o.id}`} className="mr-2 inline-flex min-h-11 items-center text-[#7a4a1d] underline">#{o.id} 함께 보기 →</Link>
        ))}</p>
      )}

      {open ? (
        <fieldset className="mt-5 border-t border-dashed border-[#3e2a1e]/30 pt-4">
          <legend className="text-sm font-semibold text-[#3e2a1e]">결정 <span className="font-normal text-[#5c4a39]">(요청을 읽고 골라 주세요)</span></legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {DECISIONS.map(([v, l]) => (
              <label key={v} className={`flex min-h-11 cursor-pointer items-center rounded border px-3 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#856236] ${decision === v ? "border-[#2d2017] bg-[#2d2017] text-[#f4f1ea]" : "border-[#3e2a1e]/30 text-[#3e2a1e]"}`}>
                <input type="radio" name="decision" value={v} checked={decision === v} onChange={() => { setDecision(v); setDone(""); }} className="sr-only" />{l}
              </label>
            ))}
          </div>
          <p className="mt-2 min-h-5 text-sm text-[#4a3a2e]">{decision ? DECISION_SEEN[decision] : ""}</p>
          <label className="mt-3 block text-sm text-[#3e2a1e]">사용자에게 보일 답변 (필수, 1,000자) · {reply.length}/1000
            <textarea rows={3} maxLength={1000} className="wk-field mt-1" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="예: 좋은 지적 감사합니다. 셰리 종류별 차이를 문서에 추가할게요." />
          </label>
          <label className="mt-3 block text-sm text-[#3e2a1e]">내부 메모 (운영자만, 1,000자)<textarea rows={2} maxLength={1000} className="wk-field mt-1" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <p className="mt-3 text-sm text-[#5c4a39]">{!decision || !reply.trim() ? "결정과 답변을 채우면 저장할 수 있어요. " : ""}저장하면 결정과 답변은 바꿀 수 없고, 요청자에게 바로 보여요.</p>
          {restored && (
            <p role="status" className="mt-3 text-sm text-[#4a3a2e]">로그인이 끝나기 전에 쓰던 결정과 답변을 채워 두었어요. 확인하고 저장하세요.
              <button type="button" onClick={() => { forget(r.id); setRestored(null); setDecision(""); setReply(""); setNote(r.internalNote ?? ""); }} className="ml-1 min-h-11 px-1 text-[#7a4a1d] underline">보관한 입력 버리기</button></p>
          )}
          {lost && (
            <div role="alert" className="mt-3 rounded border border-[#e0a35c] bg-[#3a2410] p-3 text-sm text-[#f6dcb8]">
              <p>로그인이 끝나 저장하지 못했어요. 쓴 결정과 답변은 이 브라우저에 보관했어요. 다시 로그인하고 이 요청으로 돌아오면 채워져 있어요.</p>
              <Link href="/login" onClick={() => rememberPath(`/admin/wiki-requests/${r.id}`)} className="mt-2 inline-flex min-h-11 items-center rounded bg-[#f6dcb8] px-3 font-semibold text-[#3a2410]">다시 로그인</Link>
            </div>
          )}
          {err && <p role="alert" className="mt-3 text-sm text-[#9a3b1f]">{err}</p>}
          <button type="button" disabled={!decision || !reply.trim() || busy} onClick={save} className={`mt-3 ${btnPrimary}`}>{busy ? "저장하는 중…" : "결정 저장하고 요청자에게 알리기"}</button>
        </fieldset>
      ) : (
        <section aria-labelledby="wk-decided" className="mt-5 border-t border-dashed border-[#3e2a1e]/30 pt-4 text-sm">
          <h2 id="wk-decided" className="font-semibold text-[#3e2a1e]">결정: {requestLabel(r.status, r.appliedRevisionNo)}</h2>
          {r.publicReply && <p className="mt-1 whitespace-pre-wrap break-words text-[#4a3a2e]"><span className="font-semibold">사용자에게 보인 답변:</span> {r.publicReply}</p>}
          {r.internalNote && <p className="mt-1 whitespace-pre-wrap break-words text-[#4a3a2e]"><span className="font-semibold">내부 메모:</span> {r.internalNote}</p>}
          {r.status === "WITHDRAWN" && <p className="mt-1 text-[#5c4a39]">요청자가 취소한 요청이에요.</p>}
        </section>
      )}
      {done && <p role="status" className="mt-3 rounded bg-[#3e2a1e]/10 p-3 text-sm text-[#3e2a1e]">{done}</p>}
      {accepted && !r.appliedRevisionNo && (
        <Link href={`/admin/wiki/${r.article.id}`} className="mt-3 inline-flex min-h-11 items-center rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e]">문서 편집 열기 → <span className="ml-1 text-xs text-[#5c4a39]">(공개할 때 이 요청을 체크하세요)</span></Link>
      )}
    </>
  );
}
