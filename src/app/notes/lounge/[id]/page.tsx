"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ApiResponseError } from "@/api/apiClient";
import { describeEntryError, tastingEntryApi } from "@/api/tastingEntryApi";
import { dotDate, publicFacts, entryFailure, type SaveFailure, type TastingEntry, pairingText } from "@/lib/notes/entryDraft";
import { EntryProblem, LikeButton, ReportControl, ReportPanel, useEntryActions, useEntryLike } from "../../_components/entryActions";
import { BackPill, FOCUS, LoginNeeded, NoteNav, useNoteUser } from "../../_components/NoteShell";
import { ReadOnlyStars } from "../../_components/ScrapbookView";
import { PhotoGallery } from "../../_components/NotePhotos";
import { NOTE_PHOTO_ENABLED, parsePhotos } from "@/lib/notes/notePhoto";
import { OperatorControls } from "./OperatorControls";

const note = "mx-auto mb-6 max-w-xl rounded-xl bg-black/50 px-6 py-4 text-center text-[#fdfbf7] shadow-lg backdrop-blur-sm";

function Field({ label, text }: { label: string; text: string | null }) {
  return text ? (
    <div>
      <p className="mb-1 text-sm font-bold text-[#3e2616]/80">{label}</p>
      <p className="font-kyobo whitespace-pre-wrap break-words text-lg leading-relaxed">{text}</p>
    </div>
  ) : null;
}

/** 글이 도착한 뒤에만 그린다. 좋아요·저장·신고 상태가 이 글 기준으로 시작한다. */
function Detail({ entry, onExpired }: { entry: TastingEntry; onExpired: () => void }) {
  const actions = useEntryActions(entry);
  const like = useEntryLike(entry);
  const empty = !entry.details?.appearance && !entry.nose && !entry.palate && !entry.finish && !entry.memo && !pairingText(entry.details);
  const failure = like.failure ?? actions.failure;
  return (
    <article className="note-paper font-kyobo mx-auto w-full max-w-2xl p-6 text-[#1a1a1a] md:p-10">
      <header className="mb-5 border-b border-dotted border-[#3e2616]/40 pb-4">
        <h1 className="font-kyobo text-2xl font-bold leading-tight md:text-3xl">{entry.whiskeyName}</h1>
        <p className="font-pretendard-nums mt-2 text-sm text-[#3e2616]/80">
          {entry.mine && "내가 쓴 글 · "}{entry.publishedAt ? `${dotDate(entry.publishedAt)} 공개` : entry.mine && "나만 보기"}{entry.tastedOn && ` · ${dotDate(entry.tastedOn)} 마심`}{publicFacts(entry).map((fact) => ` · ${fact}`)}
        </p>
      </header>
      {NOTE_PHOTO_ENABLED && <div className="mb-5"><PhotoGallery photos={parsePhotos(entry.photos)} name={entry.whiskeyName} onExpired={onExpired} /></div>}
      <div className="space-y-5">
        <Field label="외관" text={entry.details?.appearance ?? null} />
        <Field label="향 (Nose)" text={entry.nose} />
        <Field label="맛 (Palate)" text={entry.palate} />
        <Field label="여운 (Finish)" text={entry.finish} />
        <Field label="함께 먹은 음식" text={pairingText(entry.details)} />
        <Field label="시음 메모" text={entry.memo} />
        {empty && <p className="font-serif italic text-[#3e2616]/75">적힌 내용이 없어요.</p>}
        {entry.rating !== null && (
          <div className="border-t border-dotted border-[#3e2616]/30 pt-3">
            <p className="mb-2 text-sm font-bold text-[#3e2616]/80">{entry.mine ? "내 취향 점수" : "글쓴이 취향 점수"}</p>
            <span className="sr-only">5점 만점에 {entry.rating}점</span>
            <span aria-hidden><ReadOnlyStars value={entry.rating} size={18} /></span>
          </div>
        )}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-dotted border-[#3e2616]/30 pt-3">
        <LikeButton like={like} name={entry.whiskeyName} />
        {entry.mine
          ? <Link href={`/notes/${entry.id}`} className="inline-flex min-h-11 items-center rounded-sm bg-[#3e2616] px-4 font-serif text-sm font-bold tracking-wider text-[#fdfbf7]">내 기록 수정</Link>
          : <ReportControl id={entry.id} actions={actions} />}
      </div>
      {!entry.mine && <ReportPanel id={entry.id} actions={actions} />}
      {failure && <EntryProblem failure={failure} />}
    </article>
  );
}

export default function LoungeEntryPage() {
  const { uid, ready } = useNoteUser();
  const raw = useParams<{ id: string }>().id;
  // 들어온 탭(?sort=)으로 돌아간다(BUG-4)
  const backHref = useSearchParams().get("sort") === "latest" ? "/notes/lounge?sort=latest" : "/notes/lounge";
  const id = /^[1-9][0-9]{0,15}$/.test(raw) ? Number(raw) : null;
  const [entry, setEntry] = useState<TastingEntry | null>(null);
  const [problem, setProblem] = useState<SaveFailure | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    if (id === null) { setBusy(false); setGone(true); setProblem(entryFailure(404, null, "like")); return; }
    setBusy(true); setProblem(null); setGone(false);
    try {
      const found = await tastingEntryApi.get(id);
      setEntry(found);
    } catch (error) {
      const missing = error instanceof ApiResponseError && error.status === 404;
      setGone(missing); setProblem(describeEntryError(error, missing ? "like" : "load"));
    } finally { setBusy(false); }
  }, [id]);
  useEffect(() => { if (ready && uid !== null) void load(); else if (ready) setBusy(false); }, [ready, uid, load]);

  return (
    <div className={`notes-font-all relative min-h-screen w-full overflow-x-hidden ${FOCUS}`}>
      <div className="bg-cork relative min-h-screen w-full px-4 pb-10 pt-24 md:px-6">
        <main className="mx-auto max-w-6xl">
          {!ready || (uid !== null && busy) ? <p role="status" className={note}>불러오는 중…</p> : uid === null ? <div className={note}><LoginNeeded /></div> : (
            <>
              {problem && (
                <div className={note}>
                  <EntryProblem failure={problem} />
                  {!gone && <button type="button" onClick={() => void load()} className="min-h-11 font-bold underline underline-offset-4">{problem.needsLogin ? "로그인했다면 다시 불러오기" : "다시 불러오기"}</button>}
                  <Link href="/notes/lounge" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">라운지로 돌아가기</Link>
                </div>
              )}
              {entry && <Detail key={entry.id} entry={entry} onExpired={() => void load()} />}
              {entry && !entry.mine && <OperatorControls id={entry.id} />}
            </>
          )}
        </main>
      </div>
      <BackPill href={backHref} label="← 라운지" />
      <NoteNav active="lounge" />
    </div>
  );
}
