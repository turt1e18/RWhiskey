"use client";

import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ApiResponseError } from "@/api/apiClient";
import { describeEntryError, tastingEntryApi } from "@/api/tastingEntryApi";
import { SERVING_LABELS, dotDate, draftFromEntry, entryFailure, type EntryDraft, type TastingEntry, pairingText } from "@/lib/notes/entryDraft";
import { LoginNeeded, NoteShell, useNoteUser } from "../_components/NoteShell";
import { EntryLeaf } from "../_components/EntryLeaf";
import { Spinner } from "../_components/Spinner";
import { RecommendationNote } from "../_components/RecommendationNote";
import { NoteForm } from "../_components/NoteForm";
import { useBack } from "../_components/useBack";
import { PhotoGallery, PhotoManager } from "../_components/NotePhotos";
import { NOTE_PHOTO_ENABLED, parsePhotos, type NotePhoto } from "@/lib/notes/notePhoto";

function Row({ name, value }: { name: string; value: string | null }) {
  return value ? <div className="mt-4"><dt className="text-xs font-bold tracking-widest text-[#3e2616]/70">{name}</dt><dd className="mt-1 whitespace-pre-wrap break-words leading-7">{value}</dd></div> : null;
}

export default function NoteDetailPage() {
  const router = useRouter();
  const { uid, ready } = useNoteUser();
  const raw = useParams<{ id: string }>().id;
  const id = /^[1-9][0-9]{0,15}$/.test(raw) ? Number(raw) : null;
  const [entry, setEntry] = useState<TastingEntry | null>(null);
  const [problem, setProblem] = useState<{ message: string; needsLogin: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [preview, setPreview] = useState<EntryDraft | null>(null);
  // 새 기록을 저장한 뒤 사진 일부를 못 올렸으면 몇 장인지(와 하루 한도 때문인지) 받아 온다. 한 번 읽고 주소에서 지운다.
  const search = useSearchParams();
  const [photoNotice, setPhotoNotice] = useState(() => {
    const failed = Number(search.get("photoFailed") ?? 0);
    return failed > 0 ? { failed, daily: search.get("reason") === "daily" } : null;
  });
  useEffect(() => { if (photoNotice && id !== null && search.get("photoFailed")) router.replace(`/notes/${id}`, { scroll: false }); }, [photoNotice, id, router, search]);
  // 주소로 바로 들어온 때의 상위 화면: 이 기록을 마신 날의 달력.
  const parent = entry?.tastedOn ? `/notes/mine?month=${entry.tastedOn.slice(0, 7)}&day=${entry.tastedOn}&days=1` : "/notes/mine";
  const { back: leave } = useBack(parent);
  const photos = useMemo(() => parsePhotos(entry?.photos), [entry]);
  // 사진을 다시 올리면 실패 안내는 더 필요 없다.
  const setPhotos = useCallback((next: NotePhoto[]) => {
    setEntry((current) => {
      if (current && next.length > parsePhotos(current.photos).length) setPhotoNotice(null);
      return current && { ...current, photos: next };
    });
  }, []);
  // 저장 안내는 잠깐 보였다가 사라진다.
  useEffect(() => { if (!justSaved) return; const timer = setTimeout(() => setJustSaved(false), 8000); return () => clearTimeout(timer); }, [justSaved]);

  const load = useCallback(async () => {
    if (id === null) { setBusy(false); setNotFound(true); setProblem(entryFailure(404, null, "load")); return; }
    setBusy(true); setProblem(null); setNotFound(false);
    try { setEntry(await tastingEntryApi.get(id)); }
    catch (error) { setNotFound(error instanceof ApiResponseError && error.status === 404); setProblem(describeEntryError(error, "load")); }
    finally { setBusy(false); }
  }, [id]);
  useEffect(() => { if (ready && uid !== null) void load(); else if (ready) setBusy(false); }, [ready, uid, load]);

  // 마실 것의 유일한 수정 버튼은 "마셨어요 · 기록하기"이므로 폼도 마신 기록 모드로 시작한다.
  const initial = useMemo(() => {
    if (!entry) return null;
    const draft = draftFromEntry(entry, entry.id.toString());
    return entry.status === "WISH" ? { ...draft, status: "TASTED" as const } : draft;
  }, [entry]);

  async function remove() {
    if (!entry || busy) return;
    setBusy(true); setProblem(null);
    try { await tastingEntryApi.remove(entry.id); leave(); }
    catch (error) { setProblem(describeEntryError(error, "delete")); setBusy(false); setConfirming(false); }
  }

  return (
    <NoteShell title={entry?.whiskeyName ?? "시음 기록"} back={{ href: parent, label: "← 내 기록" }} leftPaper left={entry ? <EntryLeaf paper draft={editing && preview ? preview : draftFromEntry(entry, String(entry.id))} extra={entry.source?.kind === "AI_OPERATION" ? <RecommendationNote paper operationId={entry.source.ref} /> : undefined}
        photo={!NOTE_PHOTO_ENABLED ? undefined : entry.mine
          ? <PhotoManager entryId={entry.id} name={entry.whiskeyName} photos={photos} onPhotos={setPhotos} onExpired={() => void load()} publicNote={entry.visibility === "PUBLIC"} />
          : <div className="mt-4"><PhotoGallery photos={photos} name={entry.whiskeyName} onExpired={() => void load()} /></div>} /> : <div aria-hidden className="h-full" />}>
      {!ready ? <p role="status" className="mt-6 text-sm">불러오는 중…</p> : uid === null ? <LoginNeeded /> : (
        <>
          {busy && !entry && <Spinner label="기록을 불러오고 있어요" />}
          {problem && (
            <div role="alert" className="mt-6 rounded border border-[#a8201a]/50 bg-[#a8201a]/10 p-3 text-sm leading-6">
              {problem.message}
              {problem.needsLogin && <> <Link href="/login" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">새 탭에서 로그인</Link></>}
              {!entry && id !== null && !busy && !notFound && <button type="button" onClick={() => void load()} className="ml-2 min-h-11 font-bold underline underline-offset-4">다시 불러오기</button>}
            </div>
          )}
          {entry && initial && (editing ? (
            <NoteForm uid={uid} scope={String(entry.id)} initial={initial} entryId={entry.id} nameLocked={entry.source !== null} onPreview={setPreview}
              onSaved={(saved) => { setEntry(saved); setEditing(false); setJustSaved(true); }} onCancel={() => setEditing(false)} />
          ) : (
            <div className="mt-4">
              <p className="text-xs text-[#3e2616]/70">
                {entry.status === "WISH" ? "마실 목록" : "마신 기록"} · {entry.hidden ? "운영 검토로 숨겨짐" : entry.visibility === "PUBLIC" ? "라운지에 공개 중" : "나만 보기"} · 기록한 날 {dotDate(entry.createdAt)}
              </p>
              {justSaved && (
                <div role="status" className="mt-3 flex items-start gap-3 rounded-sm bg-[#3e2616]/10 p-3">
                  <CheckCircle2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[#3e2616]" />
                  <p className="text-sm leading-6">
                    <span className="block font-bold">기록을 저장했어요</span>
                    <span className="text-[#3e2616]/80">{entry.hidden ? "운영 검토로 숨겨진 상태라 라운지에는 보이지 않아요." : entry.visibility === "PUBLIC" ? "라운지에도 공개돼 있어요. 언제든 수정할 수 있어요." : "나만 볼 수 있어요. 언제든 수정할 수 있어요."}</span>
                  </p>
                </div>
              )}
              {photoNotice && NOTE_PHOTO_ENABLED && (
                <p role="alert" className="mt-3 rounded border border-[#a8201a]/50 bg-[#a8201a]/10 p-3 text-sm leading-6">
                  {photoNotice.daily
                    ? `기록은 저장했지만 오늘 올릴 수 있는 사진을 모두 써서 ${photoNotice.failed}장은 올리지 못했어요. 내일 사진 칸에서 다시 골라 주세요.`
                    : `기록은 저장했지만 사진 ${photoNotice.failed}장은 올리지 못했어요. 사진 칸의 '사진 추가'로 다시 골라 주세요.`}
                </p>
              )}
              {entry.hidden && <p role="status" className="mt-3 rounded border border-[#4a3728]/40 p-3 text-sm leading-6">다른 회원의 신고를 운영진이 확인해 라운지에서 숨겼어요. 이 기록은 나에게는 그대로 남아요. 내용을 고쳐도 자동으로 다시 공개되지는 않아요.</p>}
              <dl>
                <Row name="마신 날" value={entry.tastedOn ? dotDate(entry.tastedOn) : null} />
                <Row name="마신 곳" value={entry.place ? `${entry.place}${entry.placePublic && entry.visibility === "PUBLIC" ? " (라운지에도 보임)" : ""}` : null} />
                <Row name="베이스" value={entry.details?.base ?? null} />
                <Row name="마신 방법" value={entry.serving ? SERVING_LABELS[entry.serving] : null} />
                <Row name="함께 먹은 음식" value={pairingText(entry.details)} />
                <Row name="메모" value={entry.memo} />
                <Row name="외관" value={entry.details?.appearance ?? null} />
                <Row name="향" value={entry.nose} />
                <Row name="맛" value={entry.palate} />
                <Row name="여운" value={entry.finish} />
                <Row name="내 취향 점수" value={entry.rating !== null ? `${entry.rating.toFixed(1)} / 5.0` : null} />
              </dl>
              {!entry.memo && !entry.details?.appearance && !entry.nose && !entry.palate && !entry.finish && !pairingText(entry.details) && entry.rating === null && (
                <p className="mt-6 text-sm text-[#3e2616]/70">아직 적은 내용이 없어요. 수정에서 느낌을 남겨 보세요.</p>
              )}
              <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-[#3e2616]/15 pt-5">
                <button type="button" onClick={() => { setJustSaved(false); setEditing(true); }} className="min-h-12 flex-1 rounded-sm bg-[#3e2616] px-5 font-serif font-bold tracking-wider text-[#fdfbf7] shadow-sm transition hover:bg-[#573620] active:scale-[0.99]">
                  {entry.status === "WISH" ? "마셨어요 · 기록하기" : "수정"}
                </button>
                {entry.source === null && (
                  <Link href={`/notes/new`} className="inline-flex min-h-12 items-center justify-center rounded-sm border border-[#3e2616]/50 px-5 font-serif font-bold tracking-wider transition hover:bg-[#3e2616]/10">새 기록</Link>
                )}
                <button type="button" onClick={() => setConfirming(true)} className="min-h-12 rounded-sm border border-[#a8201a]/70 px-4 font-serif font-bold tracking-wider text-[#a8201a] transition hover:bg-[#a8201a]/10">삭제</button>
              </div>
              {confirming && (
                <div role="alertdialog" aria-labelledby="del-title" aria-describedby="del-desc" className="mt-4 rounded border border-[#a8201a]/50 bg-white/60 p-4">
                  <p id="del-title" className="font-bold">이 기록을 지울까요?</p>
                  <p id="del-desc" className="mt-1 text-sm leading-6">지운 기록은 되돌릴 수 없어요.</p>
                  <div className="mt-3 flex gap-3">
                    <button type="button" autoFocus disabled={busy} onClick={() => setConfirming(false)} className="min-h-11 flex-1 rounded-sm border border-[#3e2616] font-serif tracking-wider font-bold">그대로 두기</button>
                    <button type="button" disabled={busy} onClick={() => void remove()} className="min-h-11 flex-1 rounded-sm bg-[#a8201a] font-serif font-bold tracking-wider text-white disabled:opacity-60">{busy ? "지우는 중…" : "지우기"}</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </NoteShell>
  );
}
