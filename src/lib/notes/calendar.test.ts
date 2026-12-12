import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, parseDay, parseMonth, parseNewDate, shiftMonth } from './calendar';

const today = '2026-12-10';

test('달은 틀리거나 미래거나 1900년 전이면 이번 달이다', () => {
  assert.equal(parseMonth('2026-11', today), '2026-11');
  for (const bad of [null, '', '2026-13', '2026-00', '2026-1', '2027-01', '1899-12', 'abc']) assert.equal(parseMonth(bad, today), '2026-12', String(bad));
});

test('날은 그 달의 실제 날짜만 받는다', () => {
  assert.equal(parseDay('2026-12-05', '2026-12'), '2026-12-05');
  assert.equal(parseDay('2024-02-29', '2024-02'), '2024-02-29');
  for (const [value, month] of [['2026-02-29', '2026-02'], ['2026-12-05', '2026-11'], ['2026-12-00', '2026-12'], ['abc', '2026-12'], [null, '2026-12']] as const)
    assert.equal(parseDay(value, month), null, String(value));
});

test('새 기록 날짜는 쓸 수 없으면 비운다', () => {
  assert.equal(parseNewDate(today, today), today);
  assert.equal(parseNewDate('2025-01-31', today), '2025-01-31');
  for (const bad of [null, '2099-01-01', '2026-12-11', '2026-02-30', '1899-12-31', '2026-12']) assert.equal(parseNewDate(bad, today), '', String(bad));
});

test('달 이동은 해를 넘긴다', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2025-12', 1), '2026-01');
});

test('달력 칸은 일요일에 시작하고 달 밖은 비운다', () => {
  const grid = monthGrid('2026-12');
  assert.equal(grid.length % 7, 0);
  assert.equal(grid.indexOf('2026-12-01'), 2); // 화요일
  assert.equal(grid.filter(Boolean).length, 31);
  assert.equal(monthGrid('2024-02').filter(Boolean).length, 29);
  assert.equal(monthGrid('2026-02').length, 28); // 일요일에 시작하는 28일 달
});
