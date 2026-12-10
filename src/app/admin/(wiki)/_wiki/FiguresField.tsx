"use client";

import { emptyFigure, MAX_FIGURES, type FigureFile, type FigureInput } from "@/lib/wiki/figures";
import type { TocItem } from "@/components/wiki/WikiMarkdown";
import { btnText } from "./shell";

/**
 * Figure cards (design P-1 편집 화면): files come from the deployed list only; a place or file another card uses is shown but
 * blocked with "— 그림 N에서 쓰는 중"; a chosen heading that left the body is flagged on the card right away.
 */
export function FiguresField({ figures, set, files, failed, onRetry, toc }: {
  figures: FigureInput[]; set: (v: FigureInput[]) => void; files: FigureFile[] | null; failed: boolean; onRetry: () => void; toc: TocItem[];
}) {
  const put = (i: number, k: keyof FigureInput, v: string) => set(figures.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const usedBy = (i: number, k: "file" | "section", v: string) => {
    const j = figures.findIndex((x, n) => n !== i && x[k] === v);
    return j < 0 ? "" : ` — 그림 ${j + 1}에서 쓰는 중`;
  };
  const label = "text-xs text-[#3e2a1e]";
  return (
    <fieldset id="wk-figures" className="rounded border border-[#3e2a1e]/20 p-3">
      <legend className="px-1 text-sm font-semibold text-[#3e2a1e]">그림 <span className="font-normal text-[#5c4a39]">선택 · 요약 아래나 소제목(##) 아래에 한 장씩</span></legend>
      {failed && (
        <p role="alert" className="mb-2 text-sm text-[#9a3b1f]">그림 목록을 불러오지 못했어요. 이미 고른 그림은 그대로 있어요.
          <button type="button" onClick={onRetry} className="ml-1 min-h-11 px-1 underline">다시 불러오기</button></p>
      )}
      {!failed && !files && <p role="status" className="mb-2 text-sm text-[#5c4a39]">그림 목록을 불러오는 중…</p>}
      {files && files.length === 0 && <p className="mb-2 text-sm text-[#5c4a39]">배포된 그림이 아직 없어요. 그림은 FE 저장소에 먼저 넣고 배포한 뒤 고를 수 있어요.</p>}
      <ol className="space-y-3">
        {figures.map((x, i) => {
          const file = files?.find((y) => y.file === x.file);
          const lostHeading = !!x.section && x.section !== "summary" && !toc.some((t) => t.id === x.section);
          const lostFile = !!x.file && !!files && !file;
          return (
            <li key={i} className="rounded border border-[#3e2a1e]/15 bg-white/50 p-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#3e2a1e]">그림 {i + 1}</span>
                <button type="button" onClick={() => set(figures.filter((_, j) => j !== i))} className="min-h-11 px-2 text-sm text-[#9a3b1f] underline">그림 {i + 1} 빼기</button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={label}>파일 <span className="text-[#9a3b1f]">필수</span>
                  <select id={`wk-fig-${i}-file`} className="wk-field mt-0.5" value={x.file} onChange={(e) => put(i, "file", e.target.value)} aria-invalid={lostFile || undefined}>
                    <option value="" disabled>선택</option>
                    {lostFile && <option value={x.file}>{x.file} (목록에 없음)</option>}
                    {(files ?? []).map((y) => {
                      const used = usedBy(i, "file", y.file);
                      return <option key={y.file} value={y.file} disabled={!!used}>{y.file} · {y.width}×{y.height}{used}</option>;
                    })}
                    {!files && x.file && <option value={x.file}>{x.file}</option>}
                  </select>
                </label>
                <label className={label}>위치 <span className="text-[#9a3b1f]">필수</span>
                  <select id={`wk-fig-${i}-section`} className="wk-field mt-0.5" value={x.section} onChange={(e) => put(i, "section", e.target.value)} aria-invalid={lostHeading || undefined}
                    aria-describedby={lostHeading ? `wk-fig-${i}-lost` : undefined}>
                    <option value="" disabled>선택</option>
                    <option value="summary" disabled={!!usedBy(i, "section", "summary")}>요약 아래{usedBy(i, "section", "summary")}</option>
                    {toc.map((t) => {
                      const used = usedBy(i, "section", t.id);
                      return <option key={t.id} value={t.id} disabled={!!used}>소제목 ‘{t.label}’ 아래{used}</option>;
                    })}
                    {lostHeading && <option value={x.section}>사라진 소제목 ‘{x.section.replace(/-/g, " ")}’</option>}
                  </select>
                </label>
              </div>
              {lostHeading && <p id={`wk-fig-${i}-lost`} className="mt-1 text-xs font-semibold text-[#9a3b1f]">⚠ 고른 소제목 ‘{x.section.replace(/-/g, " ")}’이 본문에 없어요. 위치를 다시 고르거나, 본문의 ## 소제목을 되돌려도 돼요.</p>}
              {lostFile && <p className="mt-1 text-xs font-semibold text-[#9a3b1f]">⚠ ‘{x.file}’이 배포된 그림 목록에 없어요. 다른 파일을 고르세요.</p>}
              {file && (
                // eslint-disable-next-line @next/next/no-img-element -- same static file the public page shows
                <img src={`/wiki-assets/${file.file}`} width={file.width} height={file.height} alt="" className="mt-2 h-auto max-h-32 w-auto max-w-full rounded border border-[#3e2a1e]/15 bg-white" />
              )}
              <label className={`mt-2 block ${label}`}>대체 텍스트 <span className="text-[#9a3b1f]">공개하려면 필수</span> <span className="text-[#5c4a39]">그림이 전하는 내용을 문장으로 · {x.alt.length}/200</span>
                <textarea id={`wk-fig-${i}-alt`} rows={2} maxLength={200} className="wk-field mt-0.5" value={x.alt} onChange={(e) => put(i, "alt", e.target.value)}
                  placeholder="예: 배럴은 약 200L, 혹스헤드는 약 250L, 버트는 약 500L로 버트가 배럴의 두 배 반이다." />
              </label>
              <label className={`mt-2 block ${label}`}>설명 문구 <span className="text-[#5c4a39]">선택 · 그림 아래에 보여요 · {x.caption.length}/120</span>
                <input className="wk-field mt-0.5" maxLength={120} value={x.caption} onChange={(e) => put(i, "caption", e.target.value)} placeholder="예: 스카치 위스키 기준이며 통마다 차이가 있다." />
              </label>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className={label}>라이선스 <span className="text-[#9a3b1f]">공개하려면 필수</span>
                  <select id={`wk-fig-${i}-license`} className="wk-field mt-0.5" value={x.license} onChange={(e) => put(i, "license", e.target.value)}>
                    <option value="" disabled>선택</option>
                    <option value="SELF">직접 만듦(자체 제작)</option>
                    <option value="CC0">CC0(퍼블릭 도메인)</option>
                  </select>
                </label>
                {x.license === "CC0" && (
                  <label className={label}>저작자·출처 <span className="text-[#9a3b1f]">CC0면 필수</span>
                    <input id={`wk-fig-${i}-credit`} className="wk-field mt-0.5" maxLength={100} value={x.credit} onChange={(e) => put(i, "credit", e.target.value)} />
                  </label>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => set([...figures, emptyFigure()])} disabled={!files?.length || figures.length >= MAX_FIGURES} className={`mt-2 ${btnText}`}>+ 그림 추가</button>
      {figures.length >= MAX_FIGURES && <p className="mt-1 text-xs text-[#5c4a39]">그림은 최대 {MAX_FIGURES}장이에요.</p>}
      <p className="mt-1 text-xs text-[#5c4a39]">직접 만든 그림이나 직접 찍은 사진(상표·얼굴이 주인공이 아닌 것)만 써요. 검색해서 찾은 그림은 쓸 수 없어요.</p>
    </fieldset>
  );
}
