// 위키 그림 1단계 (WIKI_DESIGN [결정 2026-12-06 · 그림]·P-1, PLAN-WIKI-IMAGES 3-3). FE 플래그가 꺼지면 공개·편집 어디에도 그림이 없다.
export const WIKI_FIGURES = process.env.NEXT_PUBLIC_WIKI_FIGURES_ENABLED === "true";
export const FIGURE_LIST_URL = "/wiki-assets/wiki-figures.json";
export const MAX_FIGURES = 20;

/** A published figure as the public API gives it (src is already /wiki-assets/파일). */
export interface WikiFigureData {
  src: string; width: number; height: number; section: string; alt: string;
  caption?: string | null; credit?: string | null; license?: string | null;
}
/** One row of wiki-figures.json (written by scripts/check-wiki-figures.mjs). */
export interface FigureFile { file: string; format: string; width: number; height: number }
/** The editor's figure card; empty strings mean "not chosen yet". */
export interface FigureInput { file: string; section: string; alt: string; caption: string; credit: string; license: "" | "SELF" | "CC0" }

export const emptyFigure = (): FigureInput => ({ file: "", section: "", alt: "", caption: "", credit: "", license: "" });

/** Figures to show: none while the flag is off. */
export const visibleFigures = (figures: WikiFigureData[] | undefined | null): WikiFigureData[] => (WIKI_FIGURES ? figures ?? [] : []);

/** The credit line under a figure, kept outside figcaption (P-1). */
export const creditLine = (f: Pick<WikiFigureData, "license" | "credit">) =>
  f.license === "CC0" ? `그림: ${f.credit ?? ""} · CC0` : "그림: 데일리 바텐더 자체 제작";

/** First figure per section; the BE refuses a second one at publish. */
export function bySection(figures: WikiFigureData[]): Map<string, WikiFigureData> {
  const m = new Map<string, WikiFigureData>();
  for (const f of figures) if (!m.has(f.section)) m.set(f.section, f);
  return m;
}

/** Editor cards → what the preview and the public view draw (cards without a listed file are left out). */
export function previewFigures(cards: FigureInput[], files: FigureFile[]): WikiFigureData[] {
  return cards.flatMap((c) => {
    const file = files.find((x) => x.file === c.file);
    return file && c.section ? [{ src: `/wiki-assets/${c.file}`, width: file.width, height: file.height, section: c.section, alt: c.alt.trim(),
      caption: c.caption.trim() || null, credit: c.credit.trim() || null, license: c.license || null }] : [];
  });
}

export const PROBLEM_TEXT: Record<string, string> = {
  fileMissing: "파일 선택 필요", file: "파일 확인 필요(그림 목록에 없음)", duplicateFile: "다른 그림과 같은 파일", section: "위치(소제목) 확인 필요",
  duplicateSection: "다른 그림과 같은 위치", ambiguousSection: "같은 이름 소제목이 둘이에요. 본문에서 하나의 이름을 바꾸세요", alt: "대체 텍스트 필요",
  license: "라이선스 선택 필요", credit: "CC0 저작자·출처 필요",
};

export interface FigureProblem { index: number; problem: string; field: string }

/**
 * The editor's mirror of the BE publish check (design T-FIG-2). sections: the body's h2 ids with their labels (renderWikiMarkdown toc).
 * files: the deployed list, or null while it is not loaded (file membership is then left to the BE).
 */
export function figureProblems(cards: FigureInput[], sections: { id: string; label: string }[], files: FigureFile[] | null): FigureProblem[] {
  const out: FigureProblem[] = [];
  cards.forEach((c, i) => {
    const add = (problem: string, field: string) => out.push({ index: i + 1, problem, field: `wk-fig-${i}-${field}` });
    const before = cards.slice(0, i);
    if (!c.file) add("fileMissing", "file");
    else if (files && !files.some((x) => x.file === c.file)) add("file", "file");
    else if (before.some((b) => b.file === c.file)) add("duplicateFile", "file");
    const heading = sections.find((s) => s.id === c.section);
    if (!c.section) add("section", "section");
    else if (before.some((b) => b.section === c.section)) add("duplicateSection", "section");
    else if (c.section !== "summary" && !heading) add("section", "section");
    else if (heading && sections.filter((s) => s.label === heading.label).length > 1) add("ambiguousSection", "section");
    if (!c.alt.trim()) add("alt", "alt");
    if (!c.license) add("license", "license");
    else if (c.license === "CC0" && !c.credit.trim()) add("credit", "credit");
  });
  return out;
}
