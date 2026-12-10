import Link from "next/link";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
// Korean: "**셰리(Sherry)**는" — CommonMark will not close ** after punctuation when a Hangul letter follows; this plugin relaxes that for CJK.
import remarkCjkFriendly from "remark-cjk-friendly";
import type { ReactElement } from "react";
import { bySection, type WikiFigureData } from "@/lib/wiki/figures";
import { WikiFigure } from "./WikiFigure";

export interface TocItem { id: string; label: string }

type MdNode = { type: string; depth?: number; value?: string; children?: MdNode[]; data?: { hProperties?: Record<string, unknown> } };
const text = (n: MdNode): string => n.value ?? (n.children ?? []).map(text).join("");

/** Heading ids follow the figure-section rule (design F-5): trimmed, spaces → hyphens, repeats get -2, -3. */
export function headingId(label: string, seen: Map<string, number>) {
  const base = label.trim().replace(/\s+/g, "-") || "section";
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  return n === 1 ? base : `${base}-${n}`;
}

// Only the page title is h1: "#" becomes h2, and every h2 joins the table of contents with the id it renders with.
const headings = (toc: TocItem[]) => () => (tree: MdNode) => {
  const seen = new Map<string, number>();
  const walk = (n: MdNode) => {
    if (n.type === "heading") {
      if (n.depth === 1) n.depth = 2;
      const label = text(n).trim();
      const id = headingId(label, seen);
      n.data = { ...n.data, hProperties: { ...n.data?.hProperties, id } };
      if (n.depth === 2) toc.push({ id, label });
    }
    n.children?.forEach(walk);
  };
  walk(tree);
};

const components: Components = {
  img: () => null, // images are not allowed in the body (the BE refuses them too); figures come as their own field
  a: ({ href = "", children, id, ...rest }) => {
    // Footnote refs/backrefs keep their id and data/aria attributes; everything else is rebuilt from href only.
    if (href.startsWith("#")) { delete rest.node; return <a href={href} id={id} {...rest}>{children}</a>; }
    if (/^\/(?!\/)/.test(href)) return <Link href={href}>{children}</Link>;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}<span className="sr-only">(새 창)</span>
      </a>
    );
  },
  // Focusable so keyboard users can scroll a wide table sideways on narrow screens.
  table: ({ children }) => <div className="wk-table-wrap" tabIndex={0} role="region" aria-label="표, 가로로 밀어 보기"><table>{children}</table></div>,
};

/**
 * Restricted Markdown (design G-6/G-8): raw HTML is dropped, unsafe link schemes are cleared by the default urlTransform,
 * images render nothing. Called directly so one parse yields both the body and its table of contents.
 */
export function renderWikiMarkdown(md: string, figures: WikiFigureData[] = []): { body: ReactElement; toc: TocItem[] } {
  const toc: TocItem[] = [];
  const placed = bySection(figures);
  // A figure sits right under the h2 whose id it names (design P-1); summary figures are drawn by WikiArticleDoc.
  const h2: Components["h2"] = ({ children, ...rest }) => {
    delete rest.node;
    const f = typeof rest.id === "string" ? placed.get(rest.id) : undefined;
    return <><h2 {...rest}>{children}</h2>{f && <WikiFigure f={f} />}</>;
  };
  const body = Markdown({
    children: md,
    skipHtml: true,
    remarkPlugins: [remarkGfm, remarkCjkFriendly, headings(toc)],
    remarkRehypeOptions: {
      footnoteLabel: "각주",
      footnoteLabelTagName: "h2",
      footnoteLabelProperties: { className: ["wk-footnote-label"] },
      footnoteBackLabel: (i: number) => `본문 ${i + 1}번 각주로 돌아가기`,
    },
    components: placed.size ? { ...components, h2 } : components,
  }) as ReactElement;
  return { body: <div className="wk-prose">{body}</div>, toc };
}
