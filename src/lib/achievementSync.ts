"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { MUTATED_EVENT } from "@/api/apiClient";
import { achievementApi } from "@/api/achievementApi";
import { celebration, earnedMessages } from "@/lib/achievements";
import { CELEBRATE_EVENT } from "@/components/AchievementCelebration";
import { useAuthStore } from "@/store/authStore";

// 노트 저장 직후 사진 업로드처럼 요청이 이어질 때 한 번만 묻는다.
const DELAY_MS = 1_200;

export async function syncNow() {
  try {
    const { newlyEarned } = await achievementApi.sync();
    if (newlyEarned.length === 0) return;
    // 첫 업적·등급 상승은 축하 창으로, 나머지는 토스트로. 업적판을 못 받으면 토스트로 알린다.
    const board = await achievementApi.board().catch(() => null);
    const party = board && celebration(newlyEarned, board);
    if (party) { window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT, { detail: party })); return; }
    for (const message of earnedMessages(newlyEarned)) {
      // 업적 화면에서는 이미 보고 있으니 바로가기를 붙이지 않는다.
      const here = window.location.pathname.startsWith("/achievements");
      toast.success(message, here ? undefined : { action: { label: "업적 보기", onClick: () => window.location.assign("/achievements") } });
    }
  } catch {
    // 업적 알림이 실패해도 하던 일을 막지 않는다. 받은 업적은 다음 동기화 때 다시 알린다.
  }
}

/** 로그인했을 때와 기록이 바뀐 뒤 업적을 확인하고 새로 받은 것을 알린다. 앱 전체에 한 번만 둔다. */
export function useAchievementSync() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  useEffect(() => {
    if (uid === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(syncNow, DELAY_MS); };
    schedule();
    window.addEventListener(MUTATED_EVENT, schedule);
    return () => { window.removeEventListener(MUTATED_EVENT, schedule); if (timer) clearTimeout(timer); };
  }, [uid]);
}
