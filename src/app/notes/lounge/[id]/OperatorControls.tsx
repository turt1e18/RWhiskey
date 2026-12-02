"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loungeModerationApi, moderationError, type ModerationAction } from "@/api/loungeModerationApi";
import { ConfirmBox } from "@/app/admin/_components/ConfirmBox";
import { useAuthStore } from "@/store/authStore";

/** 운영자에게만 보인다. 신고 없이 글을 숨기거나 지운다. 서버가 매 요청 운영자인지 다시 확인한다. */
export function OperatorControls({ id }: { id: number }) {
  const operator = useAuthStore((s) => s.user?.operator === true);
  const [confirming, setConfirming] = useState<ModerationAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; error: boolean } | null>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const ask = (a: ModerationAction) => { opener.current = document.activeElement as HTMLElement | null; setConfirming(a); };
  // 성공하면 버튼이 사라지므로 포커스를 결과 문구로 옮긴다.
  useEffect(() => { if (result) resultRef.current?.focus(); }, [result]);
  if (!operator) return null;

  const run = async (action: ModerationAction) => {
    setBusy(true); setResult(null);
    try {
      await loungeModerationApi.moderate(id, action);
      setResult({ text: action === "HIDE" ? "숨겼어요. 라운지에서 빠졌고 글쓴이에게만 보여요." : "삭제했어요. 처리 화면에서 복구할 수 있어요.", error: false });
    } catch (e) { setResult({ text: moderationError(e), error: true }); }
    finally { setBusy(false); setConfirming(null); }
  };
  const done = result && !result.error;
  const btn = "min-h-11 rounded-sm border px-4 text-sm font-bold disabled:opacity-50";
  return (
    <section aria-label="운영자 조치" className="font-pretendard mx-auto mt-4 w-full max-w-2xl rounded-sm border border-dashed border-[#fdfbf7]/60 bg-black/60 p-4 text-[#fdfbf7]">
      <p className="text-sm font-bold">운영자 조치</p>
      {!done && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy || !!confirming} onClick={() => ask("HIDE")} className={`${btn} border-[#fdfbf7]/70`}>숨기기</button>
          <button type="button" disabled={busy || !!confirming} onClick={() => ask("DELETE")} className={`${btn} border-red-300 text-red-200`}>삭제</button>
        </div>
      )}
      {confirming && (
        <ConfirmBox label={confirming === "HIDE" ? "숨기기 확인" : "삭제 확인"} busy={busy} onConfirm={() => void run(confirming)} onCancel={() => setConfirming(null)} returnTo={opener.current}
          confirmLabel={`${confirming === "HIDE" ? "숨기기" : "삭제"} 확정`} className="mt-3 text-sm"
          confirmClass={`${btn} border-[#fdfbf7] bg-[#fdfbf7] text-[#1a1a1a]`} cancelClass={`${btn} border-[#fdfbf7]/50`}>
          <p>{confirming === "HIDE" ? "라운지에서 숨기고 이 글의 미처리 신고를 '조치함'으로 닫아요." : "글쓴이 화면에서도 사라져요. 본문·사진은 남아 있어 복구할 수 있어요."}</p>
        </ConfirmBox>
      )}
      {result && <p ref={resultRef} tabIndex={-1} role={result.error ? "alert" : "status"} className={`mt-2 text-sm outline-none ${result.error ? "text-red-200" : ""}`}>{result.text}</p>}
      <Link href={`/admin/lounge-reports/${id}`} className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4">신고·처리 기록 보기</Link>
    </section>
  );
}
