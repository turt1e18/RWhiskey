// 테이스팅 달력의 날짜 계산. month="YYYY-MM", day="YYYY-MM-DD" 문자열로만 다룬다.
// new Date("2026-12-05")·toISOString()은 시간대에 따라 하루가 밀리므로 쓰지 않는다. 요일·말일은 UTC 달력으로만 셈한다.

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const pad = (value: number) => String(value).padStart(2, "0");
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
const realDay = (value: string) => {
  const month = value.slice(0, 7), day = Number(value.slice(8));
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && MONTH.test(month) && value >= "1900-01-01" && day >= 1 && day <= daysIn(month);
};

/** 오늘(Asia/Seoul). */
export const seoulToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());

export function parseMonth(value: string | null, today: string): string {
  const current = today.slice(0, 7);
  return value !== null && MONTH.test(value) && value >= "1900-01" && value <= current ? value : current;
}

export function parseDay(value: string | null, month: string): string | null {
  return value !== null && value.slice(0, 7) === month && realDay(value) ? value : null;
}

/** /notes/new?date= 값. 쓸 수 없으면(없는 날, 미래) 빈 칸. */
export function parseNewDate(value: string | null, today: string): string {
  return value !== null && realDay(value) && value <= today ? value : "";
}

export function shiftMonth(month: string, delta: number): string {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** 일요일에 시작하는 칸 목록. 길이는 7의 배수, 달 밖은 null. */
export function monthGrid(month: string): (string | null)[] {
  const lead = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1)).getUTCDay();
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn(month) }, (_, i) => `${month}-${pad(i + 1)}`)];
  return [...cells, ...Array<null>((7 - (cells.length % 7)) % 7).fill(null)];
}
