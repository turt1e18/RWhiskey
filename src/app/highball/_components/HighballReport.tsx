"use client";
import Link from "next/link";
import { useState } from "react";
import { ApiResponseError } from "@/api/apiClient";
import { contributionApi } from "@/api/contributionApi";
import { contributionFailure } from "@/lib/contribution/contribution";

const MAX = 300;

/** 레시피의 틀린 점을 기존 제보 창구로 보낸다. 실패해도 쓴 글은 남긴다. */
export default function HighballReport({ recipeId }: { recipeId: number }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<{ message: string; authExpired: boolean } | null>(null);
  const ready = [...text.trim()].length >= 2 && !busy;
  const fieldId = `report-${recipeId}`;

  async function send() {
    setBusy(true); setError(null);
    try {
      await contributionApi.submit({ kind: "OTHER", entryPoint: "HIGHBALL", recipeId, items: [{ field: "OTHER", content: text.trim() }] });
      setSent(true);
    } catch (e) {
      const status = e instanceof ApiResponseError ? e.status : null;
      const code = e instanceof ApiResponseError ? (e.data as { code?: string } | null)?.code ?? null : null;
      setError(code === "TARGET_NOT_FOUND" ? { message: "이 레시피는 지금 목록에 없어요.", authExpired: false } : contributionFailure(status, code));
    } finally { setBusy(false); }
  }

  if (sent) return <p role="status" className="text-sm">보냈어요. 확인 결과는 <Link href="/contribute/mine" className="underline">내가 알려준 정보</Link>에서 볼 수 있어요.</p>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center self-end text-xs text-stone-600 underline underline-offset-2">틀린 점 제보</button>;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={fieldId} className="text-sm font-bold">어디가 틀렸나요?</label>
      <textarea id={fieldId} rows={3} maxLength={MAX} value={text} onChange={e => setText(e.target.value)} autoFocus
        placeholder="예: 탄산수가 더 적어야 해요" className="w-full resize-none rounded-sm border border-[#4a3728]/40 bg-white/60 p-3 text-sm outline-none focus:border-[#2d2017]" />
      <p className="text-right text-xs text-stone-600">{[...text].length}/{MAX}</p>
      {error && <p role="alert" className="text-sm text-red-800">{error.message}
        {error.authExpired && <> <Link href="/login" target="_blank" rel="noopener noreferrer" className="font-semibold underline">새 탭에서 다시 로그인</Link></>}</p>}
      <button type="button" disabled={!ready} onClick={() => void send()} className="btn-stamp font-semibold disabled:opacity-50">{busy ? "보내는 중…" : "보내기"}</button>
    </div>
  );
}
