"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiResponseError } from "@/api/apiClient";
import { useAuthStore } from "@/store/authStore";
import { Paper } from "@/components/wiki/WikiChrome";
import { AdminSwitch } from "../../_components/AdminSwitch";

export type LoadState = "loading" | "ok" | "hidden" | "error" | "off";

/** Loads once auth is known. 401/403 → "hidden" so the screen reveals nothing, like the other admin screens. */
export function useOperatorLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const { isAuthenticated, isInitialized } = useAuthStore();
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!isInitialized) return;
    if (!isAuthenticated) { setState("hidden"); return; }
    let live = true;
    setState("loading");
    load().then((d) => { if (live) { setData(d); setState("ok"); } })
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiResponseError && (e.status === 401 || e.status === 403)) setState("hidden");
        // BE flag off (design G-5): retrying will not help, so say so instead of "새로 고침".
        else setState(e instanceof ApiResponseError && (e.data as { code?: string } | undefined)?.code === "WIKI_DISABLED" ? "off" : "error");
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callers pass the values load() reads
  }, [isInitialized, isAuthenticated, tick, ...deps]);
  return { data, setData, state, reload: useCallback(() => setTick((n) => n + 1), []) };
}

/** Frame shared by the wiki admin screens (prototype AdminPage): wood background, paper, the four-way admin switch. */
export function AdminWikiPage({ active, state, banner, wide = false, children }: {
  active: "wiki" | "wikiRequests"; state: LoadState; banner?: ReactNode; wide?: boolean; children: ReactNode;
}) {
  return (
    <div className="wk-wood min-h-screen px-3 py-6 sm:px-6">
      <main id="wk-main" className={`mx-auto ${wide ? "max-w-[1400px]" : "max-w-[1100px]"}`}>
        {state === "ok" && banner}
        <Paper>
          <div className="px-4 py-5 sm:px-6">
            {state === "hidden" ? (
              <><h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">페이지를 찾을 수 없어요</h1><p className="mt-2 text-sm">주소를 다시 확인해 주세요.</p></>
            ) : (
              <>
                <AdminSwitch active={active} />
                {state === "loading" && <p role="status" className="text-sm">불러오는 중…</p>}
                {state === "error" && <p role="alert" className="text-sm text-[#9a3b1f]">불러오지 못했어요. 새로 고침해 다시 시도해 주세요.</p>}
                {state === "off" && <div role="status"><p className="wk-serif text-lg font-bold text-[#3e2a1e]">위키 기능이 꺼져 있어요</p><p className="mt-1 text-sm">서버(BE) 배포 환경 변수 WIKI_ENABLED를 true로 바꿔 다시 배포한 뒤, 이 화면을 새로 고침해 주세요.</p></div>}
                {state === "ok" && children}
              </>
            )}
          </div>
        </Paper>
      </main>
    </div>
  );
}

export function FilterTabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`min-h-11 rounded border px-3 text-sm ${value === v ? "border-[#2d2017] bg-[#2d2017] text-[#f4f1ea]" : "border-[#3e2a1e]/30 text-[#3e2a1e]"}`}>{l}</button>
      ))}
    </div>
  );
}

/**
 * Native modal (design F-7): showModal traps focus, Esc closes, focus returns to the opener.
 * The first [data-autofocus] element (e.g. the reason field) gets focus instead of a link in the content.
 */
export function AdminDialog({ open, onClose, labelledBy, children }: { open: boolean; onClose: () => void; labelledBy: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const opener = document.activeElement as HTMLElement | null;
      d.showModal();
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
      // Return focus to the opener unless something already moved it out (e.g. "고치러 가기" focused a field).
      const back = () => { const a = document.activeElement; if (!a || a === document.body || d.contains(a)) opener?.focus(); };
      d.addEventListener("close", back, { once: true });
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={labelledBy} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="wk-paper w-[min(36rem,calc(100%-2rem))] p-6 text-[#2c2c2c] backdrop:bg-black/60">
      {open && children}
    </dialog>
  );
}

export const btnPrimary = "min-h-11 rounded bg-[#2d2017] px-4 text-sm font-semibold text-[#f4f1ea]";
export const btnLine = "min-h-11 rounded border border-[#3e2a1e]/40 px-3 text-sm text-[#3e2a1e]";
export const btnDanger = "min-h-11 rounded bg-[#9a3b1f] px-4 text-sm font-semibold text-white";
export const btnText = "min-h-11 px-2 text-sm text-[#7a4a1d] underline";
