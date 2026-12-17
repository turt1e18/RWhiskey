"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { achievementApi, type AchievementBoard, type AchievementGroup, type AchievementView } from "@/api/achievementApi";
import { GROUPS, earnedCount, tierPoints, groupSummary, isSingle, levelProgress, nextGoal, percent, shortDate, sortSoon, tierName } from "@/lib/achievements";
import { syncNow } from "@/lib/achievementSync";
import { NoteShell, useNoteUser } from "../notes/_components/NoteShell";

// 받은 단계는 보석 색으로: 브론즈·실버·골드·플래티넘·다이아. 글자는 종이 위에서 읽히게 짙은 색을 유지한다.
const TIER_COLORS = [
  "border-[#a8652a] bg-[#cd7f32]/25 font-semibold",
  "border-[#7d8086] bg-[#c0c0c8]/40 font-semibold",
  "border-[#b8901f] bg-[#e6c34a]/35 font-semibold",
  "border-[#3f8f86] bg-[#bfe5df]/60 font-semibold",
  "border-[#3aa6c9] bg-[#b9ecfb]/60 font-semibold shadow-[0_0_0_1px_rgba(58,166,201,0.35)]",
];

// 포커스 표시는 바탕과 대비되게: 크림색 위에서는 갈색, 짙은 선택 탭에서는 금색.
const pill = "inline-flex min-h-11 items-center rounded-sm border px-3 font-serif text-sm tracking-wider focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const focusOnCream = "focus-visible:outline-[#3e2616]";

function Bar({ value, label, text }: { value: number; label: string; text: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={text} className="h-2 w-full overflow-hidden rounded-full bg-[#3e2616]/15">
      <div className="h-full rounded-full bg-[#c9a14a]" style={{ width: `${value}%` }} />
    </div>
  );
}

/** 왼쪽 가죽 면: 등급·점수·전체 달성률·연속 방문. */
function Summary({ board }: { board: AchievementBoard | null }) {
  if (!board) return <p className="text-sm text-[#fdfbf7]/80">나의 바 기록</p>;
  const toNext = board.nextLevelMin === null ? null : board.nextLevelMin - board.points;
  const totals = tierPoints(board.achievements);
  const earnedKinds = board.achievements.filter((v) => earnedCount(v) > 0).length;
  return (
    <div className="flex h-full flex-col gap-4 text-[#fdfbf7]/90">
      <div>
        <p className="text-xs uppercase tracking-[0.4em] text-[#fdfbf7]/70">나의 등급</p>
        <p className="mt-1 font-serif text-3xl text-[#c9a14a]">{board.level}</p>
        <p className="mt-1 text-sm">업적 점수 {board.points.toLocaleString()}점</p>
      </div>
      <div className="space-y-1">
        <div role="progressbar" aria-label="다음 등급까지" aria-valuemin={0} aria-valuemax={100} aria-valuenow={levelProgress(board)}
          aria-valuetext={toNext === null ? "가장 높은 등급" : `${board.nextLevel}까지 ${toNext}점 남음`}
          className="h-2 w-full overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-[#c9a14a]" style={{ width: `${levelProgress(board)}%` }} />
        </div>
        <p className="text-xs text-[#fdfbf7]/80">{toNext === null ? "가장 높은 등급이에요" : `${board.nextLevel}까지 ${toNext}점`}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 border-t border-[#c9a14a]/30 pt-3 text-base">
        <div><dt className="text-base text-[#fdfbf7]/70">받은 단계</dt>
          <dd className="font-serif text-3xl text-[#c9a14a]">{board.earnedTiers}개</dd>
          <dd className="text-sm text-[#fdfbf7]/70">업적 {earnedKinds}종에서</dd></div>
        <div><dt className="text-base text-[#fdfbf7]/70">남은 단계</dt>
          <dd className="font-serif text-3xl">{board.totalTiers - board.earnedTiers}개</dd>
          <dd className="text-sm text-[#fdfbf7]/70">{totals.left.toLocaleString()}점 더 받을 수 있어요</dd></div>
        <div><dt className="text-base text-[#fdfbf7]/70">전체 달성률</dt>
          <dd className="font-serif text-3xl">{percent(board.earnedTiers, board.totalTiers)}%</dd>
          <dd className="text-sm text-[#fdfbf7]/70">전체 {board.totalTiers}단계 기준</dd></div>
        <div><dt className="text-base text-[#fdfbf7]/70">연속 방문</dt>
          <dd className="font-serif text-3xl">{board.currentStreak}일</dd>
          <dd className="text-sm text-[#fdfbf7]/70">가장 길게 {board.longestStreak}일</dd></div>
      </dl>
      <p className="text-base leading-6 text-[#fdfbf7]/70">방문은 로그인한 날을, 노트는 쓴 기록을 셉니다. 마신 날이나 양과는 관계없어요.</p>
    </div>
  );
}

function Card({ view }: { view: AchievementView }) {
  const secret = view.name === null;
  const single = isSingle(view);
  const next = nextGoal(view);
  const unit = view.unit;
  // 비율은 10분마다 다시 세므로 막 받은 업적은 0%일 수 있어 0은 감춘다.
  const rarity = (r: number | null) => r !== null && r > 0 && <> · 이용자 {r}%가 받음</>;
  return (
    <li className="border-b border-dotted border-[#3e2616]/30 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-serif text-lg font-bold">
          {secret ? <><span aria-hidden="true">???</span><span className="sr-only">숨은 업적, 아직 공개되지 않음</span></> : view.name}
        </h3>
        {!single && <span className="shrink-0 text-xs text-[#3e2616]/75">{earnedCount(view)} / {view.tiers.length} 단계</span>}
      </div>
      <p className="mt-0.5 break-keep text-sm text-[#3e2616]/80">
        {secret ? `${view.description ? `단서: ${view.description}. ` : ""}받으면 이름이 보여요.` : view.description}
      </p>
      {!single && next && next.remaining !== null && (
        <div className="mt-2 space-y-1">
          <Bar value={Math.floor(next.ratio * 100)} label={`${view.name ?? "업적"} 진행`} text={`지금 ${view.value}${unit}, 다음 단계까지 ${next.remaining}${unit}`} />
          <p className="text-xs text-[#3e2616]/75">지금 {view.value}{unit} · 다음 단계까지 {next.remaining}{unit}</p>
        </div>
      )}
      {single ? (
        <p className={`mt-2 inline-block rounded-sm border px-2 py-1 text-xs ${view.tiers[0].achievedAt ? "border-[#c9a14a] bg-[#c9a14a]/20" : "border-dashed border-[#3e2616]/40 text-[#3e2616]/75"}`}>
          {view.tiers[0].achievedAt ? `받음 · ${shortDate(view.tiers[0].achievedAt)}` : "아직 받지 않았어요"} · +{view.tiers[0].points}점{rarity(view.tiers[0].rarity)}
        </p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {view.tiers.map((t, i) => (
            <li key={t.goal} className={`rounded-sm border px-2 py-1 text-xs ${t.achievedAt ? TIER_COLORS[i] ?? TIER_COLORS[2] : "border-dashed border-[#3e2616]/40 text-[#3e2616]/75"}`}>
              {t.achievedAt ? "받음" : "목표"} · {tierName(view, i)} {t.goal}{unit} · +{t.points}점
              {t.achievedAt && <> · {shortDate(t.achievedAt)}</>}
              {rarity(t.rarity)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function AchievementsPage() {
  const { uid, ready } = useNoteUser();
  const [board, setBoard] = useState<AchievementBoard | null>(null);
  const [failed, setFailed] = useState(false);
  const [group, setGroup] = useState<AchievementGroup>("FIRST");
  const [earnedOnly, setEarnedOnly] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    await syncNow(); // 새로 받은 업적을 알리고 저장한 뒤 판을 읽는다.
    try { setBoard(await achievementApi.board()); } catch { setFailed(true); }
  }, []);
  useEffect(() => { if (uid !== null) void load(); }, [uid, load]);

  const views = board ? sortSoon(board.achievements.filter((v) => v.group === group && (!earnedOnly || earnedCount(v) > 0))) : [];
  return (
    <NoteShell title="나의 바 기록" eyebrow="출석과 업적" nav={false} left={<Summary board={board} />}
      back={{ href: "/main", label: "← 메인으로" }}>
      {!ready ? <p role="status" className="mt-6 text-sm">불러오는 중…</p>
        : uid === null ? (
          <p role="status" className="mt-6 text-sm leading-6">
            로그인하면 방문한 날과 받은 업적이 쌓여요.{" "}
            <Link href="/login" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">로그인하러 가기</Link>
          </p>)
        : failed ? (
          <div role="alert" className="mt-6 space-y-3 text-sm">
            <p>업적을 불러오지 못했어요. 받은 업적은 그대로 남아 있어요.</p>
            <button type="button" onClick={() => void load()} className={`${pill} ${focusOnCream} border-[#3e2616] hover:bg-[#3e240c]/10`}>다시 시도</button>
          </div>)
        : !board ? <p role="status" className="mt-6 text-sm">업적을 세는 중…</p>
        : (
          <>
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="업적 묶음">
              {GROUPS.map((g) => {
                const s = groupSummary(board.achievements, g.key);
                const active = g.key === group;
                return (
                  <button key={g.key} type="button" aria-pressed={active} onClick={() => setGroup(g.key)}
                    className={`${pill} ${active ? "border-[#3e2616] bg-[#3e2616] text-[#fdfbf7] focus-visible:outline-[#c9a14a]" : `border-[#3e2616]/40 hover:bg-[#3e240c]/10 ${focusOnCream}`}`}>
                    {g.label} <span aria-hidden="true" className="ml-1 text-xs opacity-80">{s.earned}/{s.total}</span>
                    <span className="sr-only">, {s.total}단계 중 {s.earned}단계 받음</span>
                  </button>
                );
              })}
            </div>
            <label className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={earnedOnly} onChange={(e) => setEarnedOnly(e.target.checked)} className="h-5 w-5 accent-[#3e2616] [color-scheme:light]" />
              받은 업적만 보기
            </label>
            {views.length === 0
              ? <p className="mt-4 text-sm">{earnedOnly ? "이 묶음에서 아직 받은 업적이 없어요." : "업적이 없어요."}</p>
              : <ul className="mt-1">{views.map((v) => <Card key={v.key} view={v} />)}</ul>}
          </>
        )}
    </NoteShell>
  );
}
