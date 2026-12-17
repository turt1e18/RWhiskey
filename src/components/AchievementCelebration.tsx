"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Celebration } from "@/lib/achievements";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useAuthStore } from "@/store/authStore";

export const CELEBRATE_EVENT = "rw:achievement-celebrate";

// 닫힌 메뉴 서랍처럼 숨겨 둔 채 그려 둔 대화상자는 세지 않는다.
const otherDialogOpen = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].some((node) => 
    // checkVisibility가 없는 옛 Safari는 화면 배치 여부로 대신 판단한다.
    node.checkVisibility ? node.checkVisibility({ visibilityProperty: true }) : node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden");

/** 첫 업적·등급 상승 축하 창. 다른 모달(첫 방문 공지 등)이 열려 있으면 닫힌 뒤에 띄운다. */
export default function AchievementCelebration() {
  const [pending, setPending] = useState<Celebration | null>(null);
  const [shown, setShown] = useState<Celebration | null>(null);
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const pathname = usePathname();
  const router = useRouter();
  const here = pathname?.startsWith("/achievements") ?? false;
  const close = () => setShown(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(shown !== null, close);

  // 로그아웃·계정 전환 때 앞 계정의 축하 창을 남기지 않는다.
  useEffect(() => { setPending(null); setShown(null); }, [uid]);

  useEffect(() => {
    const onCelebrate = (event: Event) => setPending((event as CustomEvent<Celebration>).detail);
    window.addEventListener(CELEBRATE_EVENT, onCelebrate);
    return () => window.removeEventListener(CELEBRATE_EVENT, onCelebrate);
  }, []);

  useEffect(() => {
    if (!pending) return;
    const tryShow = () => {
      if (otherDialogOpen()) return false;
      setShown(pending); setPending(null); return true;
    };
    if (tryShow()) return;
    const timer = setInterval(tryShow, 400);
    return () => clearInterval(timer);
  }, [pending]);

  if (!shown) return null;
  const level = shown.kind === "level";
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="celebrate-title" aria-describedby="celebrate-desc"
        className="w-full max-w-sm rounded-2xl border border-[#c9a14a]/40 bg-[#2d2417] p-6 text-[#fdfbf7]/90 shadow-2xl md:p-8">
        <h2 id="celebrate-title" className="font-serif text-2xl text-[#c9a14a]">{level ? "등급이 올랐어요" : "첫 업적을 받았어요"}</h2>
        <div id="celebrate-desc" className="mt-4 space-y-3 text-sm leading-6">
          {level ? (
            <p><strong className="font-serif text-lg text-[#c9a14a]">{shown.level}</strong> 등급이 되었어요.</p>
          ) : (
            <p>들르고 노트를 남길수록 점수가 쌓여 등급이 올라요. 지금은 <strong className="text-[#c9a14a]">{shown.level}</strong> 등급이에요.</p>
          )}
          <ul className="space-y-1 border-y border-[#c9a14a]/30 py-3" aria-label="이번에 받은 업적">
            {shown.earned.slice(0, 5).map((a) => (
              <li key={a.code} className="flex justify-between gap-3"><span>{a.name}</span><span className="tabular-nums text-[#fdfbf7]/70">+{a.points}점</span></li>
            ))}
            {shown.earned.length > 5 && <li className="text-[#fdfbf7]/70">외 {shown.earned.length - 5}개</li>}
          </ul>
          <p className="text-[#fdfbf7]/80">
            누적 업적 점수 {shown.points.toLocaleString()}점{shown.toNext === null ? " · 가장 높은 등급이에요" : ` · ${shown.nextLevel}까지 ${shown.toNext}점`}
          </p>
        </div>
        <div className="mt-6 flex flex-col gap-2">
          {here ? (
            <button type="button" onClick={close} className="min-h-11 rounded-xl bg-[#c9a14a] px-6 font-bold text-[#1a140b] hover:bg-[#b08a3a]">확인</button>
          ) : (
            <>
              <button type="button" onClick={() => { close(); router.push("/achievements"); }}
                className="min-h-11 rounded-xl bg-[#c9a14a] px-6 font-bold text-[#1a140b] hover:bg-[#b08a3a]">업적 보러 가기</button>
              <button type="button" onClick={close} className="min-h-11 rounded-xl border border-[#fdfbf7]/30 px-6 hover:bg-white/10">닫기</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
