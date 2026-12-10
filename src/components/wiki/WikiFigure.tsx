"use client";

import { useEffect, useId, useRef, useState } from "react";
import { creditLine, type WikiFigureData } from "@/lib/wiki/figures";

type Load = "loading" | "slow" | "done" | "error";

/**
 * One figure (design P-1): the box takes its size from the stored ratio before the file arrives, a shimmer starts only after
 * 200ms (none under reduced motion, see wiki.css), a failed file shows its alt text in full with a retry. The SVG is drawn
 * only through <img>, so nothing inside it runs.
 */
export function WikiFigure({ f, eager = false }: { f: WikiFigureData; eager?: boolean }) {
  const [load, setLoad] = useState<Load>("loading");
  const [attempt, setAttempt] = useState(0);
  const img = useRef<HTMLImageElement>(null);
  const box = useRef<HTMLElement>(null);
  const altId = useId();

  useEffect(() => {
    // A cached file can finish before React attaches onLoad/onError.
    const el = img.current;
    if (el?.complete) { setLoad(el.naturalWidth > 0 ? "done" : "error"); return; }
    const t = setTimeout(() => setLoad((s) => (s === "loading" ? "slow" : s)), 200);
    return () => clearTimeout(t);
  }, [attempt]);

  const busy = load === "loading" || load === "slow";
  // A retry asks past any cached failure.
  const src = attempt ? `${f.src}?retry=${attempt}` : f.src;
  return (
    // tabIndex -1: after "다시 불러오기" the button is gone, so focus moves to the figure instead of the top of the page.
    <figure ref={box} tabIndex={-1} className="wk-figure" style={{ maxWidth: Math.round(f.width * 1.5) }}>
      {load === "error" ? (
        <div className="wk-figure-failed" role="status">
          <p className="font-semibold">그림을 불러오지 못했어요. 그림 내용은 이래요.</p>
          <p id={altId}>{f.alt}</p>
          <button type="button" aria-describedby={altId} onClick={() => { setLoad("loading"); setAttempt((n) => n + 1); requestAnimationFrame(() => box.current?.focus()); }}
            className="mt-2 min-h-11 rounded border border-[#3e2a1e]/40 px-4 text-sm text-[#3e2a1e] hover:bg-[#3e2a1e]/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#856236]">
            다시 불러오기
          </button>
        </div>
      ) : (
        <div className={`wk-figure-box${load === "slow" ? " wk-figure-slow" : ""}`} style={{ aspectRatio: `${f.width} / ${f.height}` }} aria-busy={busy || undefined}>
          {busy && <span className="sr-only">그림 불러오는 중</span>}
          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized static files; next/image would spend the Vercel transform quota (PLAN 3-3-6) */}
          <img key={attempt} ref={img} src={src} width={f.width} height={f.height} alt={f.alt} loading={eager ? "eager" : "lazy"} decoding="async"
            aria-hidden={busy || undefined} onLoad={() => setLoad("done")} onError={() => setLoad("error")} />
        </div>
      )}
      {f.caption && <figcaption className="wk-figure-caption">{f.caption}</figcaption>}
      <p className="wk-figure-credit">{creditLine(f)}</p>
    </figure>
  );
}
