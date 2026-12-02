"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAuthStore } from "@/store/authStore";
import { whiskeyV3Api } from "@/api/whiskeyV3Api";
import { ApiResponseError } from "@/api/apiClient";
import { isV3Response, type V3Response } from "@/lib/recommendations/v3Contract";
import { formatWait, restoreQueued, stopQueue, useQueuedOrder, watchQueue } from "@/lib/recommendations/queuedOrder";

const failures: Record<string, string> = {
  QUEUE_EXPIRED: "주문이 몰려 5분 안에 준비하지 못했어요. 추천 횟수는 사용하지 않았어요.",
  ORDER_CANCELLED: "주문을 취소했어요. 추천 횟수는 사용하지 않았어요.",
  AI_DAILY_EXHAUSTED: "오늘 준비할 수 있는 AI 추천이 모두 찼어요. 추천 횟수는 사용하지 않았어요. 내일 다시 이용해 주세요.",
};

/** 추천 화면을 떠난 뒤에도 걸어 둔 주문의 순번과 완료를 화면 아래에 알린다. */
export default function QueuedOrderChip() {
  const uid = useAuthStore((state) => state.user?.uid ?? undefined);
  const order = useQueuedOrder();
  const router = useRouter();
  const [ready, setReady] = useState<string | null>(null);
  const checking = useRef(false);
  useEffect(() => { if (uid) restoreQueued(uid); }, [uid]);
  const mine = order && order.async && order.uid === uid && !order.foreground ? order : null;

  useEffect(() => {
    if (!mine?.done || checking.current) return;
    const { key, uid: owner, operationId } = mine;
    checking.current = true;
    void (async () => {
      let response: V3Response | null = null;
      try { response = await whiskeyV3Api.recover(key); }
      catch (e) { if (e instanceof ApiResponseError && isV3Response(e.data)) response = e.data; }
      finally { checking.current = false; }
      if (!response) { toast.error("주문 결과를 확인하지 못했어요. 위스키 추천 화면에서 다시 확인해 주세요."); return; }
      if (response.state === "IN_PROGRESS") { watchQueue({ uid: owner, key, operationId, async: true, foreground: false }, 3_000); return; }
      // 결과를 여기서 전달했으니 추천 화면의 "이전 주문 확인" 안내는 남기지 않는다.
      try { sessionStorage.removeItem(`rwhiskey:order:v3:${owner}`); } catch { /* noop */ }
      stopQueue(key);
      const id = response.operationId;
      if (response.state === "SUCCESS" && id) {
        setReady(id);
        toast.success("오늘의 한 잔이 준비됐어요", { description: "AI 추천 기록에도 저장했어요.", duration: 15_000,
          action: { label: "보러 가기", onClick: () => { setReady(null); router.push(`/notes/ai/${encodeURIComponent(id)}`); } } });
      } else {
        toast.error(failures[response.code ?? ""] ?? "이번 주문은 준비하지 못했어요. 추천 횟수는 사용하지 않았어요. 같은 조건으로 다시 주문해 주세요.",
          { action: { label: "다시 주문하기", onClick: () => router.push("/mood/verified") }, duration: 15_000 });
      }
    })();
  }, [mine?.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const chip = "fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-[#8b6a4a] bg-[#1f1712]/95 px-4 py-2 text-sm text-[#efe2c9] shadow-lg";
  if (ready) return (
    <div className={chip} role="status">
      <span aria-hidden="true">🥃</span>
      <Link href={`/notes/ai/${encodeURIComponent(ready)}`} onClick={() => setReady(null)} className="font-semibold underline-offset-2 hover:underline">
        준비됐어요 · 보러 가기
      </Link>
      <button type="button" aria-label="알림 닫기" onClick={() => setReady(null)} className="-my-2 ml-1 min-h-11 min-w-11 text-stone-300 hover:text-white">×</button>
    </div>
  );
  if (!mine || mine.done) return null;
  const s = mine.status;
  const detail = s?.phase === "WAITING" ? (s.ahead > 0 ? `앞에 ${s.ahead}명 · ${formatWait(s.estimatedSeconds)}` : formatWait(s.estimatedSeconds))
    : s?.phase === "RUNNING" ? "곧 나와요" : "";
  return (
    <div className={chip}>
      {/* 숫자가 바뀔 때마다 읽지 않도록 알림은 단계(대기/준비)만 */}
      <span role="status" className="sr-only">{s?.phase === "RUNNING" ? "주문을 준비하고 있어요" : "주문이 순서를 기다리고 있어요"}</span>
      <span aria-hidden="true">🥃</span>
      <Link href="/mood/verified" aria-label="주문 준비 상황 보기" className="underline-offset-2 hover:underline">
        <span aria-hidden="true">주문 준비 중{detail ? ` · ${detail}` : ""}</span>
      </Link>
    </div>
  );
}
