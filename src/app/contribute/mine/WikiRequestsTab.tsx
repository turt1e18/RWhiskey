"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { authApi } from "@/api/whiskeyApi";
import { rememberPath } from "@/lib/loginRedirect";
import { wikiRequestApi, type MyWikiRequest } from "@/api/wikiRequestApi";
import { day } from "@/lib/wiki/format";
import { requestFailure, STATUS_HELP } from "@/lib/wiki/memberRequest";
import { isOpen, requestLabel } from "@/lib/wiki/requests";

const tone = (r: MyWikiRequest) =>
  r.status === "NEEDS_INFO" ? "bg-amber-100 text-amber-900"
    : r.appliedRevisionNo ? "bg-emerald-100 text-emerald-900"
      : r.status === "REJECTED" || r.status === "WITHDRAWN" ? "bg-stone-200 text-stone-700" : "bg-[#4a3728]/10 text-[#2d2017]";
const where = (a: string | null) => (a ? `‘${a.replace(/-/g, " ")}’ 부분` : "문서 전체");

/** "위키 수정 요청" tab of /contribute/mine (design F-6): status, the operator's reply, one answer to a question, withdraw before a decision. */
export default function WikiRequestsTab() {
  const [items, setItems] = useState<MyWikiRequest[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState<"" | "busy" | "failed">("");
  const [open, setOpen] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({}); // typed answers survive collapsing a row
  const [lost, setLost] = useState(false);
  const load = useCallback(() => {
    setError(null);
    wikiRequestApi.mine().then((l) => { setItems(l.items); setCursor(l.nextCursor); })
      .catch((e) => { const auth = !!requestFailure(e).authLost; setLost(auth); setError(auth ? "로그인이 만료되었어요. 다시 로그인해 주세요." : "목록을 불러오지 못했어요."); });
  }, []);
  useEffect(load, [load]);
  const replace = (r: MyWikiRequest) => setItems((l) => l?.map((x) => (x.id === r.id ? r : x)) ?? l);

  if (error) return (
    <div role="alert" className="text-sm text-red-800"><p>{error}</p>
      {lost ? <Link href="/login" onClick={() => rememberPath("/contribute/mine?tab=wiki")} className="btn-stamp mt-3 inline-flex min-h-11 w-full items-center justify-center font-semibold">다시 로그인</Link>
        : <button type="button" onClick={load} className="inline-flex min-h-11 items-center underline">다시 불러오기</button>}
    </div>
  );
  if (!items) return <p role="status" className="text-sm">불러오는 중…</p>;
  return (
    <>
      <dl className="mb-4 grid gap-1 rounded-sm bg-[#4a3728]/5 p-3 text-xs text-stone-700 sm:grid-cols-[auto_1fr] sm:gap-x-3">
        {STATUS_HELP.map(([t, d]) => <div key={t} className="contents"><dt className="font-semibold text-[#2d2017]">{t}</dt><dd>{d}</dd></div>)}
      </dl>
      {items.length === 0 ? (
        <div className="text-sm"><p>아직 보낸 위키 수정 요청이 없어요.</p>
          <p className="mt-1 text-stone-600">위키 문서 아래의 ‘정보 수정 요청’에서 보낼 수 있어요.</p>
          <Link href="/wiki" className="btn-stamp mt-4 inline-flex min-h-11 w-full items-center justify-center font-semibold">위키 보러 가기</Link></div>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((r) => (
            <li key={r.id} className="rounded-sm border border-[#4a3728]/25 bg-white/40 p-3">
              <button type="button" aria-expanded={open === r.id} onClick={() => setOpen((o) => (o === r.id ? null : r.id))} className="flex min-h-11 w-full items-start justify-between gap-3 text-left">
                <span><span className="block text-sm font-semibold">{r.article.titleKo}</span>
                  <span className="block text-xs text-stone-600">{day(r.createdAt)} · {where(r.sectionAnchor)}{r.status === "NEEDS_INFO" && r.canReply ? " · 답변을 기다려요" : ""}</span></span>
                <span className={`shrink-0 rounded-sm px-2 py-1 text-xs font-semibold ${tone(r)}`}>{requestLabel(r.status, r.appliedRevisionNo)}</span>
              </button>
              {open === r.id && <Detail r={r} onChange={replace} reply={drafts[r.id] ?? ""} setReply={(v) => setDrafts((d) => ({ ...d, [r.id]: v }))} />}
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button type="button" disabled={more === "busy"} className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-sm border border-[#4a3728]/40 text-sm" onClick={() => {
          setMore("busy");
          wikiRequestApi.mine(cursor).then((l) => { setItems((x) => [...(x ?? []), ...l.items]); setCursor(l.nextCursor); setMore(""); }).catch(() => setMore("failed"));
        }}>{more === "busy" ? "불러오는 중…" : "더 보기"}</button>
      )}
      {more === "failed" && <p role="alert" className="mt-2 text-sm text-red-800">더 불러오지 못했어요. 다시 눌러 주세요.</p>}
    </>
  );
}

function Detail({ r, onChange, reply, setReply }: { r: MyWikiRequest; onChange: (r: MyWikiRequest) => void; reply: string; setReply: (v: string) => void }) {
  const [sentNote, setSentNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askWithdraw, setAskWithdraw] = useState(false);
  const act = async (run: () => Promise<MyWikiRequest>) => {
    setBusy(true); setError(null);
    try { const next = await run(); onChange(next); setAskWithdraw(false); if (next.infoReply && !r.infoReply) { setReply(""); setSentNote(true); } }
    catch (e) {
      const f = requestFailure(e);
      // A lost security cookie comes back with GET /api/auth/me; the typed answer stays.
      if (f.csrf) { const m = await authApi.me().catch(() => null); setError(m?.authenticated ? f.message : "로그인이 만료되었어요. 쓴 답변은 이 탭을 열어 둔 채 다른 탭에서 다시 로그인한 뒤 보내 주세요."); }
      else setError(f.authLost ? "로그인이 만료되었어요. 쓴 답변은 이 탭을 열어 둔 채 다른 탭에서 다시 로그인한 뒤 보내 주세요." : f.message);
    } finally { setBusy(false); }
  };
  const question = r.status === "NEEDS_INFO" || (r.status === "IN_REVIEW" && !!r.infoReply);
  const decided = !isOpen(r.status);
  const text = (t: string) => <span className="whitespace-pre-wrap break-words">{t}</span>;
  return (
    <div className="mt-3 space-y-3 border-t border-[#4a3728]/20 pt-3 text-sm">
      <dl className="space-y-2">
        <div><dt className="font-semibold">보낸 내용</dt><dd className="text-stone-700">{text(r.problem)}</dd></div>
        {r.currentText && <div><dt className="font-semibold">지금 적힌 내용</dt><dd className="text-stone-700">{text(r.currentText)}</dd></div>}
        {r.suggestion && <div><dt className="font-semibold">고칠 내용</dt><dd className="text-stone-700">{text(r.suggestion)}</dd></div>}
        {r.sourceUrl && <div><dt className="font-semibold">근거 링크</dt><dd className="break-all text-stone-700">{r.sourceUrl}</dd></div>}
      </dl>
      {/* While no decision follows the member's answer, publicReply is still the operator's question; a decision replaces it with the reply. */}
      {decided && r.infoReply && <p className="text-stone-700"><span className="font-semibold">내가 보낸 답변:</span> {text(r.infoReply)}</p>}
      {r.publicReply && (
        <div className={`rounded-sm p-3 ${r.status === "NEEDS_INFO" && r.canReply ? "bg-amber-50" : "bg-[#4a3728]/5"}`}>
          <p className="font-semibold">{question ? "운영자 질문" : "운영자 답변"}{r.decidedAt ? ` · ${day(r.decidedAt)}` : ""}</p>
          <p className="mt-1 text-stone-700">{text(r.publicReply)}</p>
        </div>
      )}
      {r.canReply && (
        <div>
          <label htmlFor={`wr-reply-${r.id}`} className="block font-semibold">답변 (한 번 보낼 수 있어요)</label>
          <p id={`wr-reply-${r.id}-help`} className="text-xs text-stone-600">보낸 뒤에는 고치거나 다시 보낼 수 없어요 · 이메일·전화번호는 적지 말아 주세요 · {[...reply.trim()].length.toLocaleString()}/2,000</p>
          <textarea id={`wr-reply-${r.id}`} aria-describedby={`wr-reply-${r.id}-help`} rows={3} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} className="mt-1 w-full rounded-sm border border-[#4a3728]/60 bg-white/60 p-3 focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-[#2d2017]" />
          <button type="button" disabled={busy || !reply.trim()} onClick={() => void act(() => wikiRequestApi.reply(r.id, reply.trim()))}
            className="btn-stamp mt-2 inline-flex min-h-11 w-full items-center justify-center font-semibold disabled:opacity-50">{busy ? "보내는 중…" : "답변 보내기"}</button>
        </div>
      )}
      {sentNote && <p role="status" tabIndex={-1} ref={(el) => el?.focus()} className="rounded-sm bg-emerald-50 p-2 text-emerald-900 outline-none">답변을 보냈어요. 운영자가 다시 검토해요.</p>}
      {!decided && r.infoReply && <p className="text-stone-700"><span className="font-semibold">보낸 답변:</span> {text(r.infoReply)}</p>}
      {r.appliedRevisionNo && <p><Link href={`/wiki/${r.article.slug}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">고친 문서 보기 (개정판 {r.appliedRevisionNo})</Link></p>}
      {!r.appliedRevisionNo && r.status !== "WITHDRAWN" && <p><Link href={`/wiki/${r.article.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-2">문서 보기</Link></p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {r.canWithdraw && isOpen(r.status) && !askWithdraw && (
        <button type="button" disabled={busy} onClick={() => setAskWithdraw(true)} className="inline-flex min-h-11 items-center underline underline-offset-2 disabled:opacity-50">요청 취소하기</button>
      )}
      {r.canWithdraw && askWithdraw && (
        <div role="group" aria-label="요청 취소 확인" className="rounded-sm border border-red-800/30 bg-red-50 p-3">
          <p className="font-semibold">이 요청을 취소할까요?</p>
          <p className="mt-1 text-stone-700">취소하면 운영자가 확인하지 않고, 되돌릴 수 없어요. 같은 문서에 새 요청은 보낼 수 있어요.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy} onClick={() => void act(() => wikiRequestApi.withdraw(r.id))}
              className="inline-flex min-h-11 flex-1 items-center justify-center bg-[#8B1E1E] px-4 font-semibold text-white disabled:opacity-50">{busy ? "취소하는 중…" : "취소하기"}</button>
            <button type="button" autoFocus disabled={busy} onClick={() => setAskWithdraw(false)} className="btn-stamp inline-flex min-h-11 flex-1 items-center justify-center font-semibold disabled:opacity-50">그대로 두기</button>
          </div>
        </div>
      )}
    </div>
  );
}
