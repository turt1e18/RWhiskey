import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AchievementBoard, AchievementView, EarnedAchievement } from '@/api/achievementApi';
import { celebration, earnedMessages, tierPoints, groupSummary, isSingle, levelProgress, nextGoal, percent, shortDate, sortSoon, tierName } from './achievements';

const view = (key: string, value: number | null, goals: number[], earned = 0, group: AchievementView['group'] = 'NOTE'): AchievementView => ({
  key, group, hidden: group === 'HIDDEN', name: value === null ? null : key, description: null, value, unit: '',
  tiers: goals.map((goal, i) => ({ goal, points: 10, achievedAt: i < earned ? '2026-12-16T00:00:00Z' : null, rarity: 1 })),
});

test('다음 목표와 남은 수, 다 받으면 없음, 숨은 업적은 남은 수를 모름', () => {
  assert.deepEqual(nextGoal(view('a', 7, [1, 10, 30], 1)), { goal: 10, remaining: 3, ratio: 0.7 });
  assert.equal(nextGoal(view('a', 40, [1, 10, 30], 3)), null);
  assert.deepEqual(nextGoal(view('h', null, [1], 0, 'HIDDEN')), { goal: 1, remaining: null, ratio: 0 });
  // 받은 뒤 기록을 지워 값이 줄어도 음수가 되지 않는다.
  assert.equal(nextGoal(view('a', 50, [10, 30], 0))?.remaining, 0);
});

test('곧 받을 것이 먼저, 다 받은 것은 맨 뒤', () => {
  const order = sortSoon([view('done', 5, [1], 1), view('far', 1, [10]), view('near', 9, [10])]).map((v) => v.key);
  assert.deepEqual(order, ['near', 'far', 'done']);
});

test('묶음별·전체 달성률', () => {
  const all = [view('a', 3, [1, 10], 1), view('b', 0, [1], 0, 'FIRST'), view('c', 1, [1], 1, 'FIRST')];
  assert.deepEqual(groupSummary(all, 'FIRST'), { earned: 1, total: 2 });
  assert.equal(percent(17, 87), 19);
  assert.equal(percent(1, 0), 0);
});

test('등급 진행: 경계와 마지막 등급', () => {
  assert.equal(levelProgress({ points: 99, levelMin: 0, nextLevelMin: 100 }), 99);
  assert.equal(levelProgress({ points: 100, levelMin: 100, nextLevelMin: 300 }), 0);
  assert.equal(levelProgress({ points: 2000, levelMin: 1500, nextLevelMin: null }), 100);
});

test('단계 이름과 알림 문구(4개 이상은 한 줄)', () => {
  assert.equal(tierName(view('a', 0, [1, 10]), 1), '실버');
  assert.equal(tierName(view('a', 0, [1]), 0), null);
  const earned = (n: number, unit = '') => Array.from({ length: n }, (_, i) => ({ code: `X:${i + 1}`, key: 'X', name: '방문한 날', goal: i + 1, unit, points: 10 }));
  assert.deepEqual(earnedMessages(earned(1)), ['업적 달성: 방문한 날']);
  assert.deepEqual(earnedMessages(earned(2, '일')), ['업적 달성: 방문한 날 · 1일', '업적 달성: 방문한 날 · 2일']);
  assert.deepEqual(earnedMessages(earned(5)), ['업적 5개를 받았어요']);
});

test('한 번에 받는 업적 구분과 한국 날짜', () => {
  assert.equal(isSingle(view('a', 0, [1])), true);
  assert.equal(isSingle(view('a', 0, [1, 10])), false);
  assert.equal(isSingle(view('a', 0, [10])), false);
  assert.equal(shortDate('2026-12-16T16:00:00Z'), '2026.12.17'); // 한국 시간 다음 날 01시
});

const earned = (points: number, name = 'x'): EarnedAchievement => ({ code: name, key: name, name, goal: 1, unit: '', points });
const board = (points: number, earnedTiers: number, level: string, levelMin: number, nextLevelMin: number | null): AchievementBoard => ({
  points, level, levelMin, nextLevel: nextLevelMin === null ? null : 'next', nextLevelMin, earnedTiers, totalTiers: 87, currentStreak: 1, longestStreak: 1, achievements: [],
});

test('축하 모달: 첫 업적, 등급 상승, 보통 업적, 최고 등급', () => {
  // 첫 로그인: 입장·첫 방문 20점, 등급은 그대로
  assert.equal(celebration([earned(10, 'a'), earned(10, 'b')], board(20, 2, '첫 손님', 0, 100))?.kind, 'first');
  // 99점 → 109점: 손님(100) 진입
  const up = celebration([earned(10)], board(109, 9, '손님', 100, 300));
  assert.deepEqual(up && { kind: up.kind, level: up.level, nextLevel: up.nextLevel, toNext: up.toNext }, { kind: 'level', level: '손님', nextLevel: 'next', toNext: 191 });
  assert.equal(celebration([earned(10)], board(130, 10, '손님', 100, 300)), null);
  assert.equal(celebration([], board(20, 2, '첫 손님', 0, 100)), null);
  assert.equal(celebration([earned(50)], board(1520, 70, '바의 전설', 1500, null))?.toNext, null);
});

test('받은 점수와 남은 점수 합', () => {
  assert.deepEqual(tierPoints([view('a', 12, [1, 10, 30], 2), view('b', 0, [1])]), { earned: 20, left: 20 });
});
