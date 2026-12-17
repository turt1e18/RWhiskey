import type { AchievementBoard, AchievementGroup, AchievementView, EarnedAchievement } from "@/api/achievementApi";

export const GROUPS: { key: AchievementGroup; label: string }[] = [
  { key: "FIRST", label: "첫걸음" }, { key: "VISIT", label: "출석" }, { key: "NOTE", label: "기록" },
  { key: "RECOMMEND", label: "추천" }, { key: "LOUNGE", label: "라운지" }, { key: "CONTRIBUTE", label: "기여" }, { key: "HIDDEN", label: "숨은 업적" },
];

const TIER_NAMES = ["브론즈", "실버", "골드", "플래티넘", "다이아"];
/** 단계가 하나뿐인 업적은 단계 이름을 붙이지 않는다. */
export const tierName = (view: AchievementView, index: number) => view.tiers.length > 1 ? TIER_NAMES[index] ?? `${index + 1}단계` : null;

export const earnedCount = (view: AchievementView) => view.tiers.filter((t) => t.achievedAt).length;

/** 다음 목표와 남은 수. 모두 받았으면 null. 값을 모르면(숨은 업적) 남은 수도 null. */
export function nextGoal(view: AchievementView): { goal: number; remaining: number | null; ratio: number } | null {
  const next = view.tiers.find((t) => !t.achievedAt);
  if (!next) return null;
  if (view.value === null) return { goal: next.goal, remaining: null, ratio: 0 };
  const value = Math.min(view.value, next.goal);
  return { goal: next.goal, remaining: next.goal - value, ratio: value / next.goal };
}

/** "곧 받을 것" 먼저: 남은 비율이 작은 순, 다 받은 업적은 맨 뒤. */
export function sortSoon(views: AchievementView[]): AchievementView[] {
  const rank = (v: AchievementView) => { const n = nextGoal(v); return n ? 1 - n.ratio : 2; };
  return [...views].sort((a, b) => rank(a) - rank(b));
}

export function groupSummary(views: AchievementView[], group: AchievementGroup) {
  const tiers = views.filter((v) => v.group === group).flatMap((v) => v.tiers);
  return { earned: tiers.filter((t) => t.achievedAt).length, total: tiers.length };
}

/** 받은 단계와 남은 단계의 점수 합. */
export function tierPoints(views: AchievementView[]) {
  const tiers = views.flatMap((v) => v.tiers);
  const earned = tiers.filter((t) => t.achievedAt).reduce((sum, t) => sum + t.points, 0);
  return { earned, left: tiers.reduce((sum, t) => sum + t.points, 0) - earned };
}

/** 0~100, 소수점 버림. 분모가 0이면 0. */
export const percent = (part: number, whole: number) => whole > 0 ? Math.floor((part * 100) / whole) : 0;

/** 다음 등급까지의 진행(0~100). 마지막 등급이면 100. */
export function levelProgress(board: Pick<AchievementBoard, "points" | "levelMin" | "nextLevelMin">) {
  if (board.nextLevelMin === null) return 100;
  return percent(board.points - board.levelMin, board.nextLevelMin - board.levelMin);
}

/** 받은 업적 알림 문구. 여러 개(소급 등)는 한 줄로 묶는다. */
export function earnedMessages(list: EarnedAchievement[]): string[] {
  if (list.length > 3) return [`업적 ${list.length}개를 받았어요`];
  return list.map((a) => `업적 달성: ${a.name}${a.unit ? ` · ${a.goal}${a.unit}` : ""}`);
}

/** 한국 날짜 "2026.12.16". */
export const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(iso)).replace(/-/g, ".");

/** 목표가 1 하나뿐인 업적(첫걸음·숨은 업적 등)은 막대·목표 수 없이 받았는지만 보인다. */
export const isSingle = (view: AchievementView) => view.tiers.length === 1 && view.tiers[0].goal === 1;

export type Celebration = { kind: "first" | "level"; earned: EarnedAchievement[]; level: string; points: number; nextLevel: string | null; toNext: number | null };

/** 계정의 첫 업적이거나 이번에 등급이 올랐으면 축하 모달 내용을, 아니면 null. */
export function celebration(earned: EarnedAchievement[], board: AchievementBoard): Celebration | null {
  if (earned.length === 0) return null;
  const gained = earned.reduce((sum, a) => sum + a.points, 0);
  const first = board.earnedTiers === earned.length;
  const levelUp = board.points - gained < board.levelMin;
  if (!first && !levelUp) return null;
  const toNext = board.nextLevelMin === null ? null : board.nextLevelMin - board.points;
  return { kind: levelUp ? "level" : "first", earned, level: board.level, points: board.points, nextLevel: board.nextLevel, toNext };
}
