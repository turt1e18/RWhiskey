"use client";

import { useEffect, useId, useRef, useState } from "react";

const SLOW_NOTICE_MS = 10_000;
import { createPortal } from "react-dom";
import WhiskeyLoader from "@/components/WhiskeyLoader";
import { formatWait, type QueueStatus } from "@/lib/recommendations/queuedOrder";

/** 순번 안내: 줄을 서 있을 때만 앞 인원과 대략의 시간을 보여 준다. */
export function queueLine(status: QueueStatus | null | undefined): string {
  if (status?.phase !== "WAITING") return "";
  return status.ahead > 0
    ? `주문이 몰려 있어요. 앞에 ${status.ahead}명 · ${formatWait(status.estimatedSeconds)}`
    : `곧 준비를 시작해요 · ${formatWait(status.estimatedSeconds)}`;
}

export default function WhiskeyLoadingOverlay({ active, messages, queue, title, actions }: {
  active: boolean;
  messages: readonly string[];
  queue?: QueueStatus | null;
  /** 접수된(대기 중인) 주문이면 "주문을 받았어요" 같은 제목. */
  title?: string;
  /** 대기 중 주문에서만: 다른 화면 보기·취소 버튼. */
  actions?: React.ReactNode;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const descriptionId = useId();
  const [slow, setSlow] = useState(false);
  const waitingInLine = queue?.phase === "WAITING";

  // AI 응답이 길어지면(최대 약 40초) 멈춘 것이 아님을 알린다. 줄을 서 있는 동안은 순번 안내가 대신한다.
  useEffect(() => {
    setSlow(false);
    if (!active || waitingInLine || actions) return;
    const timer = setTimeout(() => setSlow(true), SLOW_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [active, waitingInLine, Boolean(actions)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active || !overlayRef.current) return;
    const overlay = overlayRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const background = Array.from(document.body.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== overlay)
      .map((element) => ({ element, inert: element.inert }));

    background.forEach(({ element }) => { element.inert = true; });
    document.body.style.overflow = "hidden";
    overlay.focus({ preventScroll: true });

    return () => {
      background.forEach(({ element, inert }) => { element.inert = inert; });
      document.body.style.overflow = previousOverflow;
      // Do not replace focus already moved to the completed recommendation.
      if ((document.activeElement === document.body || overlay.contains(document.activeElement)) &&
          previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [active]);

  if (!active || typeof document === "undefined") return null;

  // 접수된 주문이 순서를 받아 준비에 들어가면 그 단계를 따로 알린다(떠나도 된다는 안내와 모순되지 않게).
  const line = queueLine(queue) || (actions && queue?.phase === "RUNNING" ? "지금 준비하고 있어요 · 곧 나와요" : "");
  return createPortal(
    <div ref={overlayRef} role="dialog" aria-modal="true" aria-label={title ?? "위스키 추천 준비 중"}
      aria-describedby={descriptionId} tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        // 버튼이 있으면 그 안에서만 돌고, 없으면 대화상자 밖으로 나가지 않게 막는다.
        event.preventDefault();
        const focusable = Array.from(overlayRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]),a[href]") ?? []);
        if (focusable.length === 0) return;
        const index = focusable.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey ? (index <= 0 ? focusable.length - 1 : index - 1) : (index + 1) % focusable.length;
        focusable[next].focus();
      }}
      className="fixed inset-0 z-[2147483647] flex overflow-y-auto bg-black/60 px-6 py-8 backdrop-blur-sm">
      <div className="m-auto w-full max-w-sm shrink-0 px-4 py-6 text-center text-stone-100">
        {title && <p className="mb-1 text-base font-semibold">{title}</p>}
        <p id={descriptionId} className="text-sm leading-6">{waitingInLine ? "순서가 오면 바로 준비할게요" : "주문에 맞는 한 잔을 준비하고 있어요"}</p>
        <WhiskeyLoader messages={messages} />
        <p aria-live="polite" className="text-sm leading-6 text-stone-200">{line}</p>
        <p aria-live="polite" className="text-xs leading-5 text-stone-300">
          {slow && !line ? "평소보다 오래 걸리고 있어요. 길게는 40초쯤 걸릴 수 있으니 이 화면을 그대로 두세요." : ""}
        </p>
        {actions && <div className="mt-5 flex flex-col gap-2">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}
