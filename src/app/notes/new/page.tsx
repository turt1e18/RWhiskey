"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { photoErrorParts, tastingEntryApi } from "@/api/tastingEntryApi";
import { cocktailApi } from "@/api/whiskeyApi";
import { parseNewDate, seoulToday } from "@/lib/notes/calendar";
import { BEVERAGE_LABELS, emptyDraft, parseBeverage, parseSource, type EntryDraft, type TastingEntry } from "@/lib/notes/entryDraft";
import { LoginNeeded, NoteShell, useNoteUser } from "../_components/NoteShell";
import { EntryLeaf } from "../_components/EntryLeaf";
import { RecommendationNote } from "../_components/RecommendationNote";
import { Spinner } from "../_components/Spinner";
import { NoteForm } from "../_components/NoteForm";
import { useBack } from "../_components/useBack";
import { PhotoManager, type PendingPhoto } from "../_components/NotePhotos";
import { NOTE_PHOTO_ENABLED } from "@/lib/notes/notePhoto";

function NewNote() {
  const router = useRouter();
  const { uid, ready } = useNoteUser();
  const params = useSearchParams();
  const source = useMemo(() => parseSource(params.get("source")), [params]);
  // 달력에서 고른 날짜. 추천에서 온 기록이면 무시한다.
  const date = source ? "" : parseNewDate(params.get("date"), seoulToday());
  const cocktailOid = source?.kind === "COCKTAIL_ORDER" ? source.ref : null;
  // 달력·전체 목록의 "위스키 기록"/"칵테일 기록"에서 고른 주종.
  const asked = source ? null : parseBeverage(params.get("type"));
  const beverageType = cocktailOid ? "COCKTAIL" as const : asked ?? "WHISKY";
  const back = date ? `/notes/mine?month=${date.slice(0, 7)}&day=${date}&days=1` : cocktailOid ? `/cocktail/result/${encodeURIComponent(cocktailOid)}` : "/notes/mine";
  const { back: leave } = useBack(back);
  // 초안 키: 추천마다, 고른 날짜마다 따로 보관한다(안 나누면 예전 초안이 날짜를 덮는다).
  const scope = source ? `new:${source.kind}:${source.ref}` : `${date ? `new:date:${date}` : "new"}${asked ? `:${asked}` : ""}`;
  const [clientKey] = useState(() => crypto.randomUUID());
  // 칵테일 추천에서 왔으면 저장된 추천에서 이름과 베이스를 가져와 채운다(저장할 이름은 서버가 정한다).
  const [recommended, setRecommended] = useState({ whiskeyName: "", base: "" });
  const initial = useMemo(() => ({ ...emptyDraft(clientKey), tastedOn: source ? seoulToday() : date, beverageType, ...recommended }), [clientKey, source, date, beverageType, recommended]);
  const [preview, setPreview] = useState<EntryDraft>(initial);
  // 추천 하나에는 기록을 한 번만 쓴다. 이미 쓴 기록이 있으면 새 양식 대신 그 기록으로 간다.
  const [checking, setChecking] = useState(Boolean(source));
  // 저장 전에 골라 둔 사진. 기록이 저장되면 차례로 올리고 상세 화면으로 간다.
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(() => () => pendingRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  async function afterSave(entry: TastingEntry) {
    const list = pendingRef.current;
    let failed = 0;
    let daily = false;
    for (const [i, photo] of list.entries()) {
      setUploading(`사진을 올리고 있어요 (${i + 1}/${list.length})`);
      try { await tastingEntryApi.uploadPhoto(entry.id, photo.blob); }
      catch (error) { failed++; if (photoErrorParts(error).code === "PHOTO_DAILY_LIMIT") daily = true; }
    }
    // 기록은 이미 저장됐다. 못 올린 사진은 상세 화면에서 이유와 함께 알린다.
    router.replace(failed ? `/notes/${entry.id}?photoFailed=${failed}${daily ? "&reason=daily" : ""}` : `/notes/${entry.id}`);
  }
  useEffect(() => {
    if (!ready || uid === null) return;
    if (!source) { setChecking(false); return; }
    let active = true;
    setChecking(true);
    tastingEntryApi.bySource(source.kind, source.ref)
      .then((entry) => { if (active) router.replace(`/notes/${entry.id}`); })
      // 없으면(404) 새로 쓴다. 확인이 실패해도 양식은 열고, 저장할 때 서버가 같은 규칙으로 한 번 더 막는다.
      .catch(async () => {
        // 불러오지 못해도 양식은 연다. 이름은 서버가 채운다.
        const found = source.kind === "COCKTAIL_ORDER" ? await cocktailApi.getDetail(Number(source.ref)).catch(() => null) : null;
        if (!active) return;
        if (found) setRecommended({ whiskeyName: found.cocktailName, base: found.responseBaseSpirit ?? "" });
        setChecking(false);
      });
    return () => { active = false; };
  }, [ready, uid, source, router]);

  return (
    <NoteShell title={source ? "마신 뒤 남기는 기록" : "새 시음 기록"} back={{ href: back, label: cocktailOid ? "← 추천 결과" : "← 내 기록" }} leftPaper left={<EntryLeaf paper draft={source && !preview.whiskeyName ? { ...preview, beverageType, whiskeyName: `추천받은 ${BEVERAGE_LABELS[beverageType]}` } : preview} extra={source?.kind === "AI_OPERATION" ? <RecommendationNote paper operationId={source.ref} /> : undefined}
        photo={NOTE_PHOTO_ENABLED && uid !== null && !checking && !uploading ? <PhotoManager entryId={null} name={preview.whiskeyName.trim() || "새 기록"} pending={pending} onPending={setPending} /> : undefined} />}>
      {!ready ? <p role="status" className="mt-6 text-sm">불러오는 중…</p> : uid === null ? <LoginNeeded /> : checking ? <Spinner label="이미 쓴 기록이 있는지 보고 있어요" /> : uploading ? <Spinner label={uploading} /> : (
        <>
          {source && <p className="mt-3 text-sm leading-6 text-[#3e2616]/80">추천받은 {BEVERAGE_LABELS[beverageType]}의 이름은 자동으로 채워져요.</p>}
          <NoteForm uid={uid} scope={scope} initial={initial} nameLocked={Boolean(source)} source={source} onPreview={setPreview}
            onSaved={(entry) => { if (pendingRef.current.length) void afterSave(entry); else router.replace(`/notes/${entry.id}`); }} onCancel={leave} />
        </>
      )}
    </NoteShell>
  );
}

export default function NewNotePage() {
  return <Suspense fallback={null}><NewNote /></Suspense>;
}
