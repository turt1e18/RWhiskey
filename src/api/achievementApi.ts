import apiClient from "./apiClient";

export type AchievementGroup = "FIRST" | "VISIT" | "NOTE" | "RECOMMEND" | "LOUNGE" | "CONTRIBUTE" | "HIDDEN";
export interface EarnedAchievement { code: string; key: string; name: string; goal: number; unit: string; points: number }
export interface AchievementTier { goal: number; points: number; achievedAt: string | null; rarity: number | null }
/** 숨은 업적은 받기 전 key가 HIDDEN_n으로 가려지고 name·value는 null, description에는 단서가 온다. */
export interface AchievementView { key: string; group: AchievementGroup; hidden: boolean; name: string | null; description: string | null;
  value: number | null; unit: string; tiers: AchievementTier[] }
export interface AchievementBoard { points: number; level: string; levelMin: number; nextLevel: string | null; nextLevelMin: number | null;
  earnedTiers: number; totalTiers: number; currentStreak: number; longestStreak: number; achievements: AchievementView[] }

export const achievementApi = {
  /** 오늘 방문을 남기고 새로 받은 업적을 한 번만 돌려준다. */
  sync: () => apiClient<{ newlyEarned: EarnedAchievement[] }>("/api/achievements/sync", { method: "POST", timeoutMs: 10_000 }),
  board: () => apiClient<AchievementBoard>("/api/achievements", { method: "GET", timeoutMs: 10_000 }),
};
