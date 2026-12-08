"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, ImageOff, ImagePlus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { photoErrorParts, tastingEntryApi } from "@/api/tastingEntryApi";
import { PHOTO_LIMIT, checkPick, moveEarlier, photoFailure, type NotePhoto } from "@/lib/notes/notePhoto";
import { PhotoDecodeError, toUploadJpeg } from "@/lib/notes/resizePhoto";

/** 새 기록에서 저장 전에 골라 둔 사진. 저장한 뒤 차례로 올린다. */
export interface PendingPhoto { key: string; blob: Blob; url: string }

/** width·height는 서버가 준 원본 크기(골라 둔 사진은 없음). */
interface Shown { key: string; full: string; width?: number; height?: number }

/**
 * 넘겨 보기 공통: 손가락을 따라 사진 줄이 움직이고, 40px 넘게 밀고 떼면 이전·다음으로 넘어간다.
 * 첫 장·마지막 장에서 바깥으로 밀면 조금만 따라온다(더 없다는 표시).
 */
function useSwipe(index: number, last: number, go: (step: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const [drag, setDrag] = useState(0);
  const handlers = {
    onTouchStart: (e: React.TouchEvent) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, axis: null }; },
    onTouchMove: (e: React.TouchEvent) => {
      const s = start.current;
      if (!s) return;
      const dx = e.touches[0].clientX - s.x;
      const dy = e.touches[0].clientY - s.y;
      // 처음 8px 움직인 방향으로 정한다. 세로로 움직이면 페이지 스크롤이라 사진은 그대로 둔다.
      if (s.axis === null && Math.max(Math.abs(dx), Math.abs(dy)) > 8) s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (s.axis !== "x") return;
      setDrag((dx > 0 && index === 0) || (dx < 0 && index === last) ? dx / 4 : dx);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current;
      if (!s) return;
      start.current = null;
      setDrag(0);
      const dx = e.changedTouches[0].clientX - s.x;
      if (s.axis === "x" && Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    },
  };
  return { handlers, dragging: drag !== 0, drag };
}

/** 사진들을 가로로 이어 붙인 줄. 넘길 때 옆으로 밀려 움직인다(움직임 줄이기 설정이면 바로 바뀐다). */
function trackStyle(index: number, drag: number, dragging: boolean): React.CSSProperties {
  return { transform: `translateX(calc(${-index * 100}% + ${drag}px))`, transition: dragging ? "none" : undefined };
}
const TRACK = "flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none";

/** 옆 사진을 미리 받아 두어 넘길 때 빈 화면이 덜 보이게 한다. */
function usePreload(sources: string[], index: number) {
  useEffect(() => { [index - 1, index + 1].forEach((i) => { if (sources[i]) new Image().src = sources[i]; }); }, [index, sources]);
}

/**
 * 사진 크게 보기(화면 전체 슬라이드). 좌우 버튼·화살표 키·손가락으로 밀어서 넘기고, Esc나 바깥을 누르면 닫힌다.
 * 종이 카드의 transform 안에서는 fixed가 화면을 덮지 못해 body에 띄운다.
 * 열려 있는 동안 포커스는 창 안의 버튼 사이에서만 돌고 뒤 페이지는 스크롤되지 않으며, 닫으면 누른 사진으로 포커스가 돌아간다.
 */
function Lightbox({ sources, index, name, onIndex, onClose, onError }: {
  sources: string[]; index: number; name: string; onIndex: (index: number) => void; onClose: () => void; onError: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const last = sources.length - 1;
  const go = (next: number) => { if (next >= 0 && next <= last) onIndex(next); };
  const swipe = useSwipe(index, last, (step) => go(index + step));
  usePreload(sources, index);
  // 키 처리기는 한 번만 붙이므로 최신 값을 ref로 읽는다.
  const latest = useRef({ index, go, onClose });
  latest.current = { index, go, onClose };
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const { index: i, go: move, onClose: shut } = latest.current;
      if (e.key === "Escape") shut();
      else if (e.key === "ArrowLeft") { e.preventDefault(); move(i - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); move(i + 1); }
      else if (e.key === "Tab") {
        // 창 안의 버튼(닫기·이전·다음) 사이에서만 돈다.
        const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);
        if (items.length === 0) return;
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; before?.focus(); };
  }, []);
  const label = `${name} 사진 ${index + 1}/${sources.length}`;
  const nav = "absolute top-1/2 inline-flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white aria-disabled:opacity-30";
  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[100] overflow-hidden bg-black/85" onClick={onClose} {...swipe.handlers}>
      <div className={TRACK} style={trackStyle(index, swipe.drag, swipe.dragging)}>
        {sources.map((src, k) => (
          <div key={src} className="flex h-full w-full shrink-0 items-center justify-center p-4" aria-hidden={k !== index}>
            {/* eslint-disable-next-line @next/next/no-img-element -- 서명 주소라 Next 이미지 최적화를 거치지 않는다 */}
            <img src={src} alt={k === index ? label : ""} className="max-h-full max-w-full select-none object-contain" draggable={false} onClick={(e) => e.stopPropagation()} onError={onError} />
          </div>
        ))}
      </div>
      <button ref={close} type="button" onClick={onClose} aria-label="사진 닫기" className="absolute right-4 top-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
        <X className="h-6 w-6" aria-hidden />
      </button>
      {sources.length > 1 && (
        <>
          <button type="button" aria-disabled={index === 0} onClick={(e) => { e.stopPropagation(); go(index - 1); }} aria-label="이전 사진" className={`${nav} left-3`}>
            <ChevronLeft className="h-7 w-7" aria-hidden />
          </button>
          <button type="button" aria-disabled={index === last} onClick={(e) => { e.stopPropagation(); go(index + 1); }} aria-label="다음 사진" className={`${nav} right-3`}>
            <ChevronRight className="h-7 w-7" aria-hidden />
          </button>
          <p aria-live="polite" className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-sm font-bold text-white">{index + 1} / {sources.length}</p>
        </>
      )}
    </div>,
    document.body
  );
}

/**
 * 사진 칸: 큰 사진을 한 장씩 넘겨 본다(좌우 버튼·아래 점·손가락으로 밀기). 사진을 누르면 화면 전체로 크게 본다.
 * 주소가 만료돼 깨지면 onExpired로 노트를 다시 불러오게 한다(한 번만).
 */
function Slider({ items, name, index, onIndex, onExpired, coverBadge = false }: {
  items: Shown[]; name: string; index: number; onIndex: (index: number) => void; onExpired?: () => void;
  /** 내 기록에서 첫 사진에 '라운지 표지' 표시를 붙인다. */
  coverBadge?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const reported = useRef(false);
  const expired = () => { if (!reported.current && onExpired) { reported.current = true; onExpired(); } };
  const last = items.length - 1;
  const i = Math.min(Math.max(index, 0), Math.max(last, 0));
  const go = (next: number) => { if (next >= 0 && next <= last) onIndex(next); };
  const swipe = useSwipe(i, last, (step) => go(i + step));
  const sources = items.map((item) => item.full);
  usePreload(sources, i);
  // 주소별 불러오기 결과. 다시 불러온 노트는 새 주소를 주므로 자연히 '불러오는 중'부터 다시 시작한다.
  const [loaded, setLoaded] = useState<Record<string, "ready" | "error">>({});
  const [attempt, setAttempt] = useState(0);
  const mark = (src: string, value: "ready" | "error") => setLoaded((now) => ({ ...now, [src]: value }));
  // 첫 실패는 주소 만료일 수 있어 노트를 한 번 다시 불러오고(안내 없이), 그다음 실패만 안내한다.
  // 다시 받은 주소가 그대로면(같은 초에 서명) <img>가 다시 요청하지 않으므로 잠시 뒤 사진을 새로 붙인다.
  const remount = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(remount.current), []);
  const failed = (src: string) => {
    if (!onExpired || reported.current) { mark(src, "error"); return; }
    expired();
    remount.current = setTimeout(() => setAttempt((n) => n + 1), 1500);
  };
  const current = sources[i];
  const status = current ? loaded[current] : undefined;
  // 빨리 끝나는 불러오기에서 깜빡이지 않게 200ms가 지나야 움직임을 보인다.
  const [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (status) return; const timer = setTimeout(() => setSlow(true), 200); return () => clearTimeout(timer); }, [current, status]);
  const group = useRef<HTMLDivElement>(null);
  const reload = () => {
    if (current) setLoaded((now) => { const next = { ...now }; delete next[current]; return next; });
    setAttempt((n) => n + 1);
    reported.current = false;
    expired();
    // 누른 버튼이 사라지므로 사진 버튼으로 포커스를 옮긴다.
    setTimeout(() => group.current?.querySelector<HTMLElement>("[data-slide]")?.focus(), 50);
  };
  if (items.length === 0) return null;
  // 끝에서도 버튼을 숨기지 않고 흐리게 둔다(숨기면 그 버튼에 있던 키보드 포커스가 사라진다).
  const nav = "absolute top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white aria-disabled:opacity-30";
  const badge = "absolute top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-bold text-white";
  return (
    <>
      {/* 종이에 붙인 사진처럼 옅은 바탕과 테두리. 세로로 미는 손가락은 페이지 스크롤로 넘긴다. */}
      <div ref={group} className="relative aspect-[4/3] w-full touch-pan-y overflow-hidden rounded-sm bg-[#3e2616]/10 ring-1 ring-[#3e2616]/30" role="group" aria-roledescription="사진 넘겨 보기"
        aria-label={`${name} 사진 ${i + 1}/${items.length}`} {...swipe.handlers}>
        {/* 깨진 사진은 크게 볼 것이 없으므로 키보드·낭독기에서도 뺀다. */}
        <button type="button" data-slide onClick={() => setOpen(true)} aria-label={`${name} ${i + 1}번째 사진 크게 보기`}
          aria-hidden={status === "error" || undefined} disabled={status === "error"}
          className="block h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9a14a]">
          {/* 버튼 안에는 span만 둘 수 있다. */}
          <span className={TRACK} style={trackStyle(i, swipe.drag, swipe.dragging)}>
            {items.map((item, k) => (
              // 첫 장만 바로 받고 나머지는 늦게 받는다(옆 장은 usePreload가 미리 받는다).
              // eslint-disable-next-line @next/next/no-img-element -- 서명 주소라 Next 이미지 최적화를 거치지 않는다
              <img key={`${item.key}-${attempt}`} src={item.full} alt="" width={item.width} height={item.height} loading={k === 0 ? "eager" : "lazy"} decoding="async"
                className="h-full w-full shrink-0 select-none object-contain" draggable={false} onLoad={() => mark(item.full, "ready")} onError={() => failed(item.full)} />
            ))}
          </span>
        </button>
        {!status && (
          <span className={`pointer-events-none absolute inset-0 bg-[#e9dcc6] ${slow ? "animate-pulse motion-reduce:animate-none" : ""}`}>
            <span className="sr-only">사진 불러오는 중</span>
          </span>
        )}
        {status === "error" && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#efe4d2] p-4 text-center text-[#3e2616]">
            <ImageOff className="h-7 w-7" strokeWidth={1.5} aria-hidden />
            <p className="text-sm font-bold">사진을 불러오지 못했어요.</p>
            <p className="text-xs leading-5">{onExpired ? "사진은 지워지지 않았어요. 연결을 확인한 뒤 다시 불러와 주세요." : "골라 둔 사진을 열 수 없어요. 지우고 다시 골라 주세요."}</p>
            <button type="button" onClick={reload} className="inline-flex min-h-11 items-center rounded-sm border border-[#3e2616]/50 bg-white/70 px-3 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3e2616]">다시 불러오기</button>
          </div>
        )}
        {items.length > 1 && (
          <>
            <button type="button" aria-disabled={i === 0} onClick={() => go(i - 1)} aria-label="이전 사진" className={`${nav} left-2`}><ChevronLeft className="h-6 w-6" aria-hidden /></button>
            <button type="button" aria-disabled={i === last} onClick={() => go(i + 1)} aria-label="다음 사진" className={`${nav} right-2`}><ChevronRight className="h-6 w-6" aria-hidden /></button>
            <span aria-hidden className={`${badge} right-2`}>{i + 1} / {items.length}</span>
          </>
        )}
        {coverBadge && items.length > 1 && i === 0 && <span aria-hidden className={`${badge} left-2`}>라운지 표지</span>}
      </div>
      <span className="sr-only" aria-live="polite">{`${name} 사진 ${i + 1}/${items.length}${coverBadge && items.length > 1 && i === 0 ? ", 라운지 표지" : ""}`}</span>
      {items.length > 1 && (
        <div className="flex justify-center">
          {items.map((item, k) => (
            <button key={item.key} type="button" onClick={() => go(k)} aria-label={`${k + 1}번째 사진 보기`} aria-current={k === i ? "true" : undefined}
              className="inline-flex h-11 w-11 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3e2616]">
              <span className={`block h-2 w-2 rounded-full ${k === i ? "bg-[#3e2616]" : "bg-[#3e2616]/30"}`} />
            </button>
          ))}
        </div>
      )}
      {open && <Lightbox sources={sources} index={i} name={name} onIndex={onIndex} onClose={() => setOpen(false)} onError={expired} />}
    </>
  );
}

/** 읽기 전용(라운지 상세 등). 사진이 없으면 아무것도 그리지 않는다. */
export function PhotoGallery({ photos, name, onExpired }: { photos: NotePhoto[]; name: string; onExpired?: () => void }) {
  const [index, setIndex] = useState(0);
  if (photos.length === 0) return null;
  return <Slider items={photos.map((p) => ({ key: p.id, full: p.fullUrl, width: p.width, height: p.height }))} name={name} index={index} onIndex={setIndex} onExpired={onExpired} />;
}

type ManagerProps = {
  name: string;
  onExpired?: () => void;
  /** 라운지에 공개 중인 기록이면 올리는 즉시 다른 사람에게 보인다고 알린다. */
  publicNote?: boolean;
} & (
  | { entryId: number; photos: NotePhoto[]; onPhotos: (photos: NotePhoto[]) => void }
  | { entryId: null; pending: PendingPhoto[]; onPending: (pending: PendingPhoto[]) => void }
);

const tool = "inline-flex min-h-11 items-center justify-center gap-1 rounded-sm border border-[#3e2616]/50 bg-white/70 px-3 text-sm font-bold text-[#3e2616] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3e2616] disabled:opacity-50";

/**
 * 내 기록의 사진 고치기. 저장된 기록(entryId)은 바로 서버에 반영하고, 아직 저장 전인 새 기록은 골라 둔 사진(pending)만 관리한다.
 * 고른 사진은 브라우저에서 1600px JPEG로 다시 그려(위치 정보 제거) 보낸다. '앞으로'·'지우기'는 지금 보고 있는 사진에 적용된다.
 */
export function PhotoManager(props: ManagerProps) {
  const { name, onExpired, publicNote = false } = props;
  const saved = props.entryId !== null;
  const count = saved ? props.photos.length : props.pending.length;
  const [current, setCurrent] = useState(0);
  const shown = Math.min(current, Math.max(count - 1, 0));
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [retry, setRetry] = useState<Blob[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
  // 지운 뒤 잠깐 보여 주는 결과 안내.
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => { if (!done) return; const timer = setTimeout(() => setDone(null), 4000); return () => clearTimeout(timer); }, [done]);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // 버튼이 사라지거나 바뀐 뒤 포커스를 이어 갈 곳(다시 그려진 다음에 옮긴다).
  const focusLater = (selector: string) => setTimeout(() => box.current?.querySelector<HTMLElement>(selector)?.focus(), 50);
  // 최신 목록을 참조한다(여러 장을 차례로 올리는 동안 props가 바뀐다).
  const latest = useRef(props);
  latest.current = props;

  async function upload(jpegs: Blob[]) {
    if (latest.current.entryId === null) return;
    const id = latest.current.entryId;
    const failed: Blob[] = [];
    let message: string | null = null;
    let login = false;
    for (const [i, jpeg] of jpegs.entries()) {
      setBusy(`사진을 올리고 있어요 (${i + 1}/${jpegs.length})`);
      try {
        const photo = await tastingEntryApi.uploadPhoto(id, jpeg);
        const now = latest.current;
        // 방금 올린 사진을 보여 준다.
        if (now.entryId !== null) { now.onPhotos([...now.photos, photo]); setCurrent(now.photos.length); }
      } catch (error) {
        const { status, code } = photoErrorParts(error);
        message = photoFailure(status, code);
        if (status === 401) login = true;
        // 한도·형식 문제는 다시 보내도 같다. 연결·저장소·로그인 문제만 다시 시도할 수 있게 남긴다.
        if (status === null || status === 401 || status >= 500) failed.push(jpeg);
      }
    }
    setRetry(failed);
    setProblem(message);
    setNeedsLogin(login);
    setBusy(null);
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setProblem(null); setRetry([]); setNeedsLogin(false); setConfirm(false);
    const room = PHOTO_LIMIT - count;
    const jpegs: Blob[] = [];
    let message: string | null = files.length > room ? `한 기록에는 사진을 ${PHOTO_LIMIT}장까지 붙일 수 있어요. 앞의 ${Math.max(room, 0)}장만 올려요.` : null;
    for (const file of files.slice(0, Math.max(room, 0))) {
      const wrong = checkPick(file, room - jpegs.length);
      if (wrong) { message = wrong; continue; }
      setBusy("사진을 준비하고 있어요…");
      try { jpegs.push(await toUploadJpeg(file)); }
      catch (error) { message = error instanceof PhotoDecodeError ? "이 브라우저에서는 이 사진을 열 수 없어요. 아이폰 사진(HEIC)이라면 사진 앱에서 JPG로 내보낸 뒤 올려 주세요." : "사진을 준비하지 못했어요. 다른 사진을 골라 주세요."; }
    }
    setBusy(null);
    if (latest.current.entryId === null) {
      const now = latest.current;
      now.onPending([...now.pending, ...jpegs.map((blob) => ({ key: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) }))]);
      if (jpegs.length) setCurrent(now.pending.length);
      setProblem(message);
      return;
    }
    if (message) setProblem(message);
    if (jpegs.length) await upload(jpegs).then(() => { if (message) setProblem((now) => now ?? message); });
  }

  async function remove(index: number) {
    setConfirm(false); setProblem(null);
    const now = latest.current;
    // 지운 뒤에는 남은 사진(없으면 '사진 추가')을 보여 주고 그쪽으로 포커스를 옮긴다.
    const after = () => {
      setCurrent(Math.max(0, index >= count - 1 ? index - 1 : index));
      setDone(count - 1 > 0 ? `사진을 지웠어요. 남은 사진 ${count - 1}장` : "사진을 지웠어요.");
      focusLater("[data-slide], [data-add]");
    };
    if (now.entryId === null) {
      URL.revokeObjectURL(now.pending[index].url);
      now.onPending(now.pending.filter((_, i) => i !== index));
      after();
      return;
    }
    const target = now.photos[index];
    setBusy("사진을 지우고 있어요…");
    try {
      await tastingEntryApi.removePhoto(now.entryId, target.id);
      const fresh = latest.current;
      if (fresh.entryId !== null) fresh.onPhotos(fresh.photos.filter((p) => p.id !== target.id));
      after();
    } catch (error) {
      const { status, code } = photoErrorParts(error);
      setProblem(photoFailure(status, code));
    } finally { setBusy(null); }
  }

  async function earlier(index: number) {
    setProblem(null);
    const now = latest.current;
    // 옮긴 사진을 계속 보여 주고, 맨 앞이 되어 '앞으로'가 사라지면 '지우기'로 포커스를 옮긴다.
    setCurrent(index - 1);
    focusLater(index - 1 > 0 ? "[data-move]" : "[data-del]");
    if (now.entryId === null) { now.onPending(moveEarlier(now.pending, index)); return; }
    const before = now.photos;
    const next = moveEarlier(before, index);
    now.onPhotos(next);
    try { now.onPhotos(await tastingEntryApi.reorderPhotos(now.entryId, next.map((p) => p.id))); }
    catch (error) {
      const { status, code } = photoErrorParts(error);
      const fresh = latest.current;
      if (fresh.entryId !== null) fresh.onPhotos(before);
      setCurrent(index);
      setProblem(photoFailure(status, code));
    }
  }

  const items: Shown[] = saved
    ? (props as { photos: NotePhoto[] }).photos.map((p) => ({ key: p.id, full: p.fullUrl, width: p.width, height: p.height }))
    : (props as { pending: PendingPhoto[] }).pending.map((p) => ({ key: p.key, full: p.url }));
  const pick = () => input.current?.click();

  return (
    <div ref={box} className="mt-4">
      {count === 0 ? (
        <button type="button" data-add disabled={busy !== null} onClick={pick}
          className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-1 rounded-sm border border-dashed border-[#3e2616]/50 bg-[#3e2616]/5 text-[#3e2616]/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3e2616] disabled:opacity-60 sm:aspect-[4/3]">
          <ImagePlus className="h-8 w-8" strokeWidth={1.5} aria-hidden />
          <span className="text-sm font-bold">사진 추가 <span className="font-normal">(선택)</span></span>
          <span className="text-xs">0/{PHOTO_LIMIT} · 병·잔·라벨 사진</span>
        </button>
      ) : (
        <>
          <Slider items={items} name={name} index={shown} onIndex={(k) => { setConfirm(false); setCurrent(k); }} onExpired={saved ? onExpired : undefined} coverBadge />
          {confirm ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-sm border border-[#a8201a]/40 bg-[#a8201a]/5 p-2">
              <p className="mr-auto text-sm font-bold">{shown + 1}번째 사진을 지울까요? <span className="font-normal">되돌릴 수 없어요.</span></p>
              <button type="button" disabled={busy !== null} onClick={() => void remove(shown)} className={`${tool} border-[#a8201a] text-[#a8201a]`}>지우기</button>
              <button type="button" autoFocus onClick={() => { setConfirm(false); focusLater("[data-del]"); }} className={tool}>취소</button>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {shown > 0 && (
                // 2번째 사진은 한 칸 옮기면 바로 표지가 되므로 그 뜻대로 부른다.
                <button type="button" data-move disabled={busy !== null} onClick={() => void earlier(shown)}
                  aria-label={shown === 1 ? "2번째 사진을 라운지 표지로 쓰기" : `${shown + 1}번째 사진을 앞으로 옮기기`} className={tool}>
                  <ArrowLeft className="h-4 w-4" aria-hidden />{shown === 1 ? "표지로 쓰기" : "앞으로 옮기기"}
                </button>
              )}
              <button type="button" data-del disabled={busy !== null} onClick={() => setConfirm(true)} aria-label={`${shown + 1}번째 사진 지우기`} className={tool}>
                <Trash2 className="h-4 w-4" aria-hidden />지우기
              </button>
              {count < PHOTO_LIMIT && (
                <button type="button" data-add disabled={busy !== null} onClick={pick} className={`${tool} ml-auto`}>
                  <ImagePlus className="h-4 w-4" aria-hidden />사진 추가 <span className="font-normal">{count}/{PHOTO_LIMIT}</span>
                </button>
              )}
            </div>
          )}
        </>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void onPick(e)} />
      <p className={`mt-2 text-xs leading-5 ${saved && publicNote ? "font-bold text-[#3e2616]" : "text-[#3e2616]/70"}`}>
        {!saved ? "골라 둔 사진은 아직 올라가지 않았어요. 기록을 저장하면 촬영 위치 정보를 지우고 함께 올라가요. 공개로 저장하면 라운지에서도 보여요. 페이지를 나가면 골라 둔 사진은 사라져요."
          : publicNote ? "이 기록은 라운지에 공개 중이라 올린 사진이 바로 다른 사람에게도 보여요. 얼굴·영수증·연락처가 찍힌 사진은 피해 주세요."
          : "촬영 위치 정보는 지우고 올려요. 기록을 공개하면 사진도 라운지에서 보여요."}
        {count >= 2 && " 첫 번째 사진이 라운지 카드 표지가 돼요. '앞으로 옮기기'로 순서를 바꿀 수 있어요."}
      </p>
      {busy && <p role="status" className="mt-2 text-sm font-bold">{busy}</p>}
      {!busy && done && <p role="status" className="mt-2 text-sm font-bold">{done}</p>}
      {problem && (
        <p role="alert" className="mt-2 rounded border border-[#a8201a]/50 bg-[#a8201a]/10 p-2 text-sm leading-6">
          {problem}
          {needsLogin && <> <a href="/login" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">새 탭에서 로그인</a></>}
          {retry.length > 0 && <> <button type="button" disabled={busy !== null} onClick={() => void upload(retry)} className="min-h-11 font-bold underline underline-offset-4">다시 시도</button></>}
        </p>
      )}
    </div>
  );
}
