"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiResponseError } from "@/api/apiClient";
import { authApi } from "@/api/whiskeyApi";
import { revalidateWiki, wikiAdminApi, type AdminArticle, type AdminRevision, type ListItem } from "@/api/wikiAdminApi";
import { rememberPath } from "@/lib/loginRedirect";
import { day } from "@/lib/wiki/format";
import {
  CTA_OPTIONS, CSRF_NOT_REFRESHED, dropStash, emptyForm, errorText, fromArticle, fromRevision, isCsrfExpired, persist, publishChecks, sameForm, slugFromEnglish,
  SOURCE_KIND_OPTIONS, sourceGaps, sourceWarnings, stash, STATUS_LABEL, toDraft, TYPE_OPTIONS, unstash, type EditorForm,
} from "@/lib/wiki/editor";
import { renderWikiMarkdown } from "@/components/wiki/WikiMarkdown";
import { WikiArticleDoc, type WikiDocData } from "@/components/wiki/WikiArticleDoc";
import type { Check } from "@/lib/wiki/editor";
import { AdminDialog, AdminWikiPage, btnDanger, btnLine, btnPrimary, btnText, useOperatorLoad } from "./shell";
import { FIGURE_LIST_URL, previewFigures, WIKI_FIGURES, type FigureFile } from "@/lib/wiki/figures";
import { FiguresField } from "./FiguresField";
import { applyImport, importAiPrompt, IMPORT_MAX_BYTES, IMPORT_TEMPLATE, toImportMd, type ImportWarning } from "@/lib/wiki/importMd";

type Category = { code: string; name: string };
type Band = { kind: "ok" | "warn"; text: string; retry?: boolean };
type DialogKind = null | "publish" | "archive" | "delete" | "revision";

/** Every article (all statuses) once, for related-article search and the "links only to public articles" check. */
async function catalog(): Promise<ListItem[]> {
  const out: ListItem[] = [];
  let cursor: string | undefined;
  do {
    const page = await wikiAdminApi.list({ status: "all", cursor });
    out.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor && out.length < 2000); // shortcut: stops at 2,000 articles; page the search on the server if the wiki grows past that
  return out;
}

const today = () => day(new Date().toISOString());
const isAuthLost = (e: unknown) => e instanceof ApiResponseError && e.status === 401;
const isConflict = (e: unknown) => e instanceof ApiResponseError && ((e.data as { code?: string })?.code === "WIKI_CHANGED");
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** Preview data in the public view's shape, so the preview is the published page's own component (design F-7). */
function previewData(f: EditorForm, a: AdminArticle | null, items: ListItem[], categories: Category[], files: FigureFile[] = []): WikiDocData {
  const d = toDraft(f);
  return {
    slug: f.slug, titleKo: d.titleKo, titleEn: d.titleEn || undefined, aliases: f.aliases, type: f.type,
    category: { code: f.categoryCode, name: categories.find((c) => c.code === f.categoryCode)?.name ?? "" },
    summary: d.summary, seoDescription: d.seoDescription || undefined, bodyMd: d.bodyMd,
    sources: d.sources.filter((s) => s.title),
    // Public pages list only published related articles. shortcut: the admin list has no article type, so an empty note falls back to "용어".
    related: f.related.flatMap((r) => {
      const x = items.find((i) => i.id === r.articleId && i.status === "PUBLISHED");
      return x ? [{ slug: x.slug, titleKo: x.titleKo, type: "TERM" as const, category: { code: x.categoryCode, name: "" }, summary: "", updatedAt: "", note: r.note }] : [];
    }),
    cta: f.ctaCode ? { code: f.ctaCode, text: d.ctaText } : undefined, figures: previewFigures(f.figures, files),
    reviewedAt: f.reviewedAt || undefined, firstPublishedAt: a?.firstPublishedAt ?? undefined, revisionNo: (a?.revisions[0]?.revNo ?? 0) + 1,
  };
}

/** Links inside the preview must not navigate away from unsaved input; in-page anchors still work. */
function PreviewFrame({ children }: { children: ReactNode }) {
  return (
    <div onClickCapture={(e) => {
      const link = (e.target as HTMLElement).closest("a");
      if (link && !link.getAttribute("href")?.startsWith("#")) e.preventDefault();
    }}>{children}</div>
  );
}

export default function Editor({ id }: { id: number | null }) {
  const router = useRouter();
  const [articleId, setArticleId] = useState(id);
  const [article, setArticle] = useState<AdminArticle | null>(null);
  const [saved, setSaved] = useState<EditorForm>(emptyForm);
  const [f, setF] = useState<EditorForm>(emptyForm);
  const [items, setItems] = useState<ListItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stashed, setStashed] = useState<EditorForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [authLost, setAuthLost] = useState(false);
  const [band, setBand] = useState<Band | null>(null);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [focusField, setFocusField] = useState("");
  // what: "‘a.md’ 파일을" or "붙여넣은 텍스트를", read as "{what} 불러왔어요".
  const [imported, setImported] = useState<{ what: string; filled: string[]; warnings: ImportWarning[]; prev?: EditorForm } | null>(null);
  const [pasting, setPasting] = useState(false);
  const [visited, setVisited] = useState<number[]>([]);
  const [pasteText, setPasteText] = useState("");
  // Copy result; on failure the text stays on screen to select by hand.
  const [copied, setCopied] = useState<{ ok: boolean; text: string; manual?: string } | null>(null);
  const [downloaded, setDownloaded] = useState("");
  const [dragging, setDragging] = useState(false);
  const dropRef = useRef<((files: File[]) => void) | null>(null);
  // A file dragged onto the editor imports like the file button; without this the browser opens the file and leaves the page.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = dropRef.current ? "copy" : "none";
      if (!dropRef.current) return;
      setDragging(true);
      // dragover repeats while the file is over the page and stops once it leaves.
      clearTimeout(t); t = setTimeout(() => setDragging(false), 200);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); clearTimeout(t); setDragging(false);
      dropRef.current?.(Array.from(e.dataTransfer!.files));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => { clearTimeout(t); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);
  const [figFiles, setFigFiles] = useState<FigureFile[] | null>(null);
  const [figFailed, setFigFailed] = useState(false);
  // The deployed figure list, read fresh (the BE reads the same file on every save). Only with the figure flag on.
  const loadFigures = () => {
    if (!WIKI_FIGURES) return;
    setFigFailed(false);
    fetch(FIGURE_LIST_URL, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((list: FigureFile[]) => { if (!Array.isArray(list)) throw new Error("list"); setFigFiles(list); })
      .catch(() => setFigFailed(true));
  };
  useEffect(loadFigures, []);

  const { state, reload } = useOperatorLoad(async () => {
    const [a, list, cats] = await Promise.all([id ? wikiAdminApi.get(id) : Promise.resolve(null), catalog(), wikiAdminApi.categories().catch(() => [])]);
    const form = a ? fromArticle(a) : { ...emptyForm(), sources: [] };
    setArticle(a); setSaved(form); setF(form); setItems(list); setCategories(cats);
    const s = unstash(sessionStorage, id ?? "new");
    setStashed(s && !sameForm(s, form) ? s : null);
    return true;
  }, [id]);

  const dirty = !sameForm(f, saved);
  const set = <K extends keyof EditorForm>(k: K, v: EditorForm[K]) => setF((x) => ({ ...x, [k]: v }));

  // Leaving with unsaved input: browser close/reload asks natively; links inside the app ask too (beforeunload does not fire for them).
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      const link = (e.target as HTMLElement).closest?.("a");
      const href = link?.getAttribute("href");
      if (!link || !href || href.startsWith("#") || link.target === "_blank" || link.closest("[data-preview]") || link.hasAttribute("data-safe-leave")) return;
      if (!window.confirm("저장하지 않은 입력이 있어요. 이 화면을 떠날까요?")) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", click, true); };
  }, [dirty]);

  // "고치러 가기": runs after the dialog has closed (child effect first), so the field keeps focus over the opener.
  useEffect(() => {
    if (!focusField || dialog) return;
    const t = setTimeout(() => {
      const el = focusField === "wk-sources"
        ? document.querySelector<HTMLElement>("#wk-sources input") ?? document.getElementById("wk-source-add")
        : document.getElementById(focusField);
      const fold = el?.closest("details");
      if (fold) fold.open = true;
      el?.scrollIntoView({ block: "center" });
      el?.focus();
      setFocusField("");
    }, 0);
    return () => clearTimeout(t);
  }, [focusField, dialog, tab]);

  // Below lg the actions sit in the bottom bar, far from the messages at the top: bring a new message into view.
  useEffect(() => {
    if (!(error || band || authLost || conflict) || !window.matchMedia("(max-width: 1023px)").matches) return;
    document.getElementById("wk-msg")?.scrollIntoView({ block: "start" });
  }, [error, band, authLost, conflict]);

  const publicSlugs = useMemo(() => new Set(items.filter((i) => i.status === "PUBLISHED").map((i) => i.slug)), [items]);
  const figs = useMemo(() => (WIKI_FIGURES ? previewFigures(f.figures, figFiles ?? []) : []), [f.figures, figFiles]);
  const md = useMemo(() => renderWikiMarkdown(f.bodyMd, figs), [f.bodyMd, figs]);
  const checks = publishChecks(f, publicSlugs, md.toc, figFiles);

  /** Common failure handling: 401 keeps the input in this browser, 409 keeps it on screen, the rest show one sentence. */
  const fail = (e: unknown) => {
    if (isAuthLost(e)) { stash(sessionStorage, articleId ?? "new", f); setAuthLost(true); return; }
    if (isConflict(e)) { setConflict(true); return; }
    // CSRF cookie gone: GET /api/auth/me hands out a new one and tells whether the session survived.
    if (isCsrfExpired(e)) {
      authApi.me().then((m) => { if (m.authenticated) setError(errorText(e)); else fail(new ApiResponseError(401, {}, "")); })
        .catch(() => setError(CSRF_NOT_REFRESHED));
      return;
    }
    setError(errorText(e));
  };
  const adopt = (a: AdminArticle) => {
    const form = fromArticle(a);
    setArticle(a); setSaved(form); setF(form); setConflict(false); setError("");
    dropStash(sessionStorage, articleId ?? "new");
    if (!articleId) { setArticleId(a.id); dropStash(sessionStorage, a.id); window.history.replaceState(null, "", `/admin/wiki/${a.id}`); }
  };
  /** Failure inside the publish/archive dialog: keep the dialog (and its reason, checked requests) unless the way back is outside it. */
  const dialogFail = async (e: unknown): Promise<string | null> => {
    if (isCsrfExpired(e)) {
      const m = await authApi.me().catch(() => null);
      if (!m) return CSRF_NOT_REFRESHED;
      if (m.authenticated) return errorText(e);
      e = new ApiResponseError(401, {}, "");
    }
    if (isAuthLost(e) || isConflict(e)) { setDialog(null); fail(e); return null; }
    return errorText(e);
  };
  const refreshPublic = async (done: string) => {
    const ok = await revalidateWiki();
    const lead = done ? `${done} ` : "";
    setBand(ok ? { kind: "ok", text: `${lead}공개 화면 갱신됨.` } : { kind: "warn", text: `${lead}공개 화면 갱신 실패 — 최대 1시간 뒤 자동 반영돼요.`, retry: true });
  };

  const save = async (): Promise<AdminArticle | null> => {
    setBusy(true); setError(""); setBand(null);
    const slugMoved = article?.status === "PUBLISHED" && f.slug.trim() !== saved.slug;
    try {
      const a = await persist(wikiAdminApi, article ? { article, form: saved } : null, f);
      adopt(a);
      if (slugMoved) await refreshPublic("주소를 바꿨어요. 옛 주소는 새 주소로 연결돼요.");
      else setBand({ kind: "ok", text: article ? "초안을 저장했어요. 공개 화면은 공개하기 전까지 그대로예요." : "새 문서를 초안으로 저장했어요." });
      return a;
    } catch (e) {
      fail(e);
      // Some writes may have landed before the failure; compare against what the server holds now (input stays as typed).
      if (article && !isAuthLost(e) && !isCsrfExpired(e)) wikiAdminApi.get(article.id).then((a) => { setArticle(a); setSaved(fromArticle(a)); }).catch(() => {});
      return null;
    } finally { setBusy(false); }
  };

  const refreshCatalog = () => catalog().then(setItems).catch(() => {});

  if (state !== "ok") { dropRef.current = null; return <AdminWikiPage active="wiki" state={state}>{null}</AdminWikiPage>; }

  const isNew = !article;
  const neverPublished = !article?.firstPublishedAt;
  // Fills the form only; saving stays the operator's "초안 저장" (design: import never publishes or saves).
  const refuse = (what: string, w: string) => setImported({ what, filled: [], warnings: [{ text: w }] });
  const importText = (what: string, text: string) => {
    if ((!isNew || dirty) && !window.confirm("파일에 있는 항목만 바뀌고, 파일에 없는 항목은 지금 입력이 그대로 남아요. 서버의 문서는 ‘초안 저장’ 전까지 바뀌지 않아요. 불러올까요?")) return false;
    const r = applyImport(f, text, { items, categories, selfId: article?.id ?? null, isNew });
    setF(r.form);
    setImported({ what, filled: r.filled, warnings: r.warnings, prev: f });
    setVisited([]);
    setTab("edit");
    return true;
  };
  const importFile = async (file: File) => {
    const what = `‘${file.name}’ 파일을`;
    if (!/\.(md|markdown|txt)$/i.test(file.name)) return refuse(what, "마크다운 파일(.md·.markdown·.txt)만 불러올 수 있어요.");
    if (file.size > IMPORT_MAX_BYTES) return refuse(what, "파일이 200KB를 넘어서 불러오지 않았어요.");
    importText(what, await file.text());
  };
  const importPaste = () => {
    if (new Blob([pasteText]).size > IMPORT_MAX_BYTES) return refuse("붙여넣은 텍스트를", "200KB를 넘어서 불러오지 않았어요.");
    if (importText("붙여넣은 텍스트를", pasteText)) { setPasting(false); setPasteText(""); }
  };
  // The current input, saved or not, in the import format; the browser saves it (nothing goes to the server).
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toImportMd(f, items)], { type: "text/markdown;charset=utf-8" }));
    // Without a slug the Korean title names the file, so several drafts do not all become "새-문서 (n).md".
    a.download = `${(f.slug.trim() || f.titleKo.trim().replace(/[\\/:*?"<>|]/g, "").slice(0, 60) || "새-문서")}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const kept = f.related.filter((r) => items.some((i) => i.id === r.articleId)).length;
    setDownloaded(`‘${a.download}’로 내려받았어요. 서버에는 저장되지 않았고, 그림·관련 문서 메모·처음이라면 순서는 빠졌어요.${kept < f.related.length ? ` 관련 문서는 ${f.related.length}건 중 ${kept}건만 넣었어요.` : ""}`);
  };
  const copy = (what: string, text: string, after = "") => navigator.clipboard.writeText(text).then(
    () => setCopied({ ok: true, text: `${what}을 복사했어요.${after}` }),
    () => setCopied({ ok: false, text: `${what}을 복사하지 못했어요(브라우저가 막았을 수 있어요). 아래 상자에서 직접 선택해 복사해 주세요.`, manual: text }),
  );
  // No drop while a dialog is open: the import would land behind it.
  dropRef.current = dialog ? null : (files) => {
    if (files.length === 1) void importFile(files[0]);
    else if (files.length > 1) refuse(`‘${files.map((x) => x.name).join(", ")}’ 파일을`, "파일은 한 번에 하나만 불러올 수 있어요.");
  };
  const doc = previewData(f, article, items, categories, figFiles ?? []);

  const banner = (
    <div id="wk-msg" className="scroll-mt-3">
      {authLost && (
        <div role="alert" className="mb-3 rounded border border-[#e0a35c] bg-[#3a2410] p-3 text-sm text-[#f6dcb8]">
          <p>로그인이 끝나 저장하지 못했어요. 입력은 이 브라우저에 보관했어요. 다시 로그인하고 이 문서로 돌아오면 ‘불러오기’가 나와요.</p>
          <Link href="/login" data-safe-leave onClick={() => rememberPath(articleId ? `/admin/wiki/${articleId}` : "/admin/wiki/new")} className="mt-2 inline-flex min-h-11 items-center rounded bg-[#f6dcb8] px-3 font-semibold text-[#3a2410]">다시 로그인</Link>
        </div>
      )}
      {stashed && (
        <div role="status" className="mb-3 rounded border border-[#e0a35c] bg-[#3a2410] p-3 text-sm text-[#f6dcb8]">
          <p>저장하지 못한 입력이 있어요(로그인이 끝났을 때 이 브라우저에 보관한 것).</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => { setF(stashed); setStashed(null); }} className="min-h-11 rounded bg-[#f6dcb8] px-3 font-semibold text-[#3a2410]">불러오기</button>
            <button type="button" onClick={() => { dropStash(sessionStorage, articleId ?? "new"); setStashed(null); }} className="min-h-11 rounded border border-[#e0a35c] px-3 text-[#f6dcb8]">버리기</button>
          </div>
        </div>
      )}
      {conflict && article && <ConflictBanner form={f} articleId={article.id} categories={categories} onReload={() => { setConflict(false); reload(); }} />}
      {band && (
        <p role="status" className={`mb-3 flex flex-wrap items-center gap-2 rounded border p-3 text-sm ${band.kind === "ok" ? "border-[#8fbf8f] bg-[#16301a] text-[#d6f0d6]" : "border-[#e0a35c] bg-[#3a2410] text-[#f6dcb8]"}`}>
          {band.text}
          {band.retry && <button type="button" onClick={() => refreshPublic("")} className="min-h-11 rounded bg-[#f6dcb8] px-3 font-semibold text-[#3a2410]">다시 시도</button>}
        </p>
      )}
      {error && <p role="alert" className="mb-3 rounded border border-[#e0a35c] bg-[#3a2410] p-3 text-sm text-[#f6dcb8]">{error}</p>}
    </div>
  );

  return (
    <AdminWikiPage active="wiki" state="ok" banner={banner} wide>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="wk-serif text-xl font-bold text-[#3e2a1e]">{isNew ? "새 문서" : saved.titleKo}</h1>
        <span className="wk-chip">{isNew ? "초안 · 아직 저장 안 함" : `${STATUS_LABEL(article)}${neverPublished ? " · 공개 이력 없음" : ""}`}</span>
        <span className="text-xs text-[#5c4a39]">
          {article?.published && `공개 중인 개정판 ${article.published.revNo}`}
          {dirty ? <strong className="hidden text-[#9a3b1f] lg:inline">{article?.published && " · "}● 저장 안 됨</strong> : `${article?.published ? " · " : ""}${article ? `초안 저장 ${day(article.draftUpdatedAt)}` : "아직 저장 안 함"}`}
        </span>
        {article?.status === "PUBLISHED" && <a href={`/wiki/${article.slug}`} target="_blank" rel="noopener noreferrer" className={`${btnText} lg:ml-auto`}>공개 문서 열기<span className="sr-only">(새 창)</span> ↗</a>}
        {/* Below lg the main actions stay at the bottom of the screen; archive/delete live apart in 문서 관리 (UX review 5). */}
        <div role="group" aria-label="저장과 공개" className={`fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-[#3e2a1e]/20 bg-[#f4f1ea] px-3 py-2 shadow-[0_-2px_8px_rgba(0,0,0,0.15)] lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none ${article?.status === "PUBLISHED" ? "" : "lg:ml-auto"}`}>
          <span className="mr-auto text-xs text-[#5c4a39] lg:hidden">{dirty ? <strong className="text-[#9a3b1f]">● 저장 안 됨</strong> : isNew ? "아직 저장 안 함" : "저장됨 · 바뀐 내용 없음"}</span>
          <button type="button" onClick={save} disabled={busy || !dirty} className={btnLine}>{busy ? "저장 중…" : "초안 저장"}</button>
          {article?.status !== "ARCHIVED" && <button type="button" onClick={() => setDialog("publish")} disabled={busy} className={btnPrimary}>공개하기…</button>}
          {article?.status === "ARCHIVED" && (
            <button type="button" disabled={busy || dirty} className={btnLine} onClick={async () => {
              setBusy(true); setError("");
              try { adopt(await wikiAdminApi.unarchive(article.id, article.version)); setBand({ kind: "ok", text: "보관을 풀었어요. 초안으로 돌아왔고, 공개하려면 ‘공개하기’를 누르세요." }); refreshCatalog(); }
              catch (e) { fail(e); } finally { setBusy(false); }
            }}>보관 해제</button>
          )}
        </div>
      </div>
      {!dirty && !isNew && <p className="mt-1 hidden text-xs text-[#5c4a39] lg:block">바뀐 내용이 없어 ‘초안 저장’이 꺼져 있어요.</p>}
      {article?.status === "ARCHIVED" && dirty && <p className="mt-1 text-xs text-[#5c4a39]">보관 해제는 입력을 저장하거나 되돌린 뒤에 할 수 있어요.</p>}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className={`${btnLine} inline-flex cursor-pointer items-center focus-within:outline focus-within:outline-2 focus-within:outline-[#7a4a1d]`}>
          마크다운 파일 불러오기
          <input type="file" accept=".md,.markdown,text/markdown,text/plain" className="sr-only"
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void importFile(file); }} />
        </label>
        <button type="button" aria-expanded={pasting} aria-controls="wk-paste-box" onClick={() => { setPasting(!pasting); if (!pasting) setFocusField("wk-paste"); }} className={`${btnLine} ${pasting ? "bg-[#3e2a1e]/10 font-semibold" : ""}`}>텍스트 붙여넣어 불러오기</button>
        <button type="button" onClick={download} className={btnLine}>마크다운으로 내려받기</button>
        <span className="hidden text-sm text-[#4a3a2e] lg:inline">.md 파일을 이 화면에 끌어다 놓아도 돼요</span>
        <details className="min-w-0 basis-full text-sm text-[#3e2a1e] sm:basis-auto" onToggle={() => setCopied(null)}>
          <summary className="flex min-h-11 cursor-pointer items-center text-[#7a4a1d] underline">파일 형식 보기</summary>
          <p className="mt-1 text-xs text-[#5c4a39]">.md 파일 하나로 입력칸을 채워요. 파일에 있는 항목만 바뀌고, 저장은 ‘초안 저장’을 눌러야 해요. 그림은 그림 칸에서 따로 넣어요.
            필수는 제목(한)과 주소(새 문서)이고, 공개하려면 요약·분야·출처 1건 이상이 있어야 해요. 분야: {categories.map((c) => `${c.code}(${c.name})`).join(" · ") || "목록을 불러오지 못했어요"}</p>
          <p className="mt-1 text-xs text-[#5c4a39]">‘마크다운으로 내려받기’는 지금 입력(저장 전 포함)을 이 형식으로 내려받아요. 그림·관련 문서 메모·처음이라면 순서는 형식에 없어서 빠져요.</p>
          <p className="mt-2 text-xs font-semibold text-[#7a2e14]">AI가 쓴 내용과 출처는 틀리거나 지어낸 것일 수 있어요. 불러온 뒤 출처 링크를 직접 열어 확인하고 저장해 주세요.</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" onClick={() => void copy("형식", IMPORT_TEMPLATE)} className={btnLine}>형식 복사</button>
            <button type="button" onClick={() => void copy("AI에게 줄 안내문", importAiPrompt(categories), " 붙여넣은 뒤 ‘주제’ 줄을 채워 주세요.")} className={btnLine}>AI에게 줄 안내문 복사</button>
          </div>
          <p role="status" className={`mt-1 text-xs ${copied?.ok === false ? "text-[#9a3b1f]" : "text-[#2f5a2f]"}`}>{copied?.text}</p>
          {copied?.manual && <textarea readOnly aria-label="복사할 내용" rows={8} className="wk-field mt-1 font-mono text-xs" value={copied.manual} onFocus={(e) => e.currentTarget.select()} />}
          <pre tabIndex={0} aria-label="파일 형식 예시" className="mt-2 max-h-80 overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7a4a1d] rounded border border-[#3e2a1e]/20 bg-white/70 p-3 text-xs leading-relaxed">{IMPORT_TEMPLATE}</pre>
        </details>
      </div>
      <p role="status" className="mt-1 text-xs text-[#2f5a2f]">{downloaded}</p>
      {pasting && (
        <div id="wk-paste-box" className="mt-2 rounded border border-[#3e2a1e]/25 bg-white/70 p-3">
          <label htmlFor="wk-paste" className="text-sm font-semibold text-[#3e2a1e]">불러올 마크다운 <span className="font-normal text-[#5c4a39]">파일 형식과 같아요 · 저장은 ‘초안 저장’을 눌러야 해요</span></label>
          <textarea id="wk-paste" rows={8} className="wk-field mt-1 font-mono text-[13px]" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"---\ntitleKo: 제목\n---\n본문"} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={importPaste} disabled={!pasteText.trim()} className={btnPrimary}>입력칸 채우기</button>
            <button type="button" onClick={() => setPasting(false)} className={btnLine}>닫기</button>
          </div>
        </div>
      )}
      {/* Hidden once the imported input is saved (dirty goes false); a refusal stays until closed. */}
      {imported && (dirty || !imported.prev) && (
        <div role="status" className="mt-3 rounded border border-[#3e2a1e]/25 bg-white/70 p-3 text-sm text-[#2c2c2c]">
          {!imported.prev ? <p className="font-semibold text-[#9a3b1f]">{imported.what} 불러오지 못했어요. {imported.warnings[0].text}</p> : (
            <>
              <p className="font-semibold text-[#3e2a1e]">{imported.what} 불러왔어요{imported.warnings.length ? ` · 확인할 것 ${imported.warnings.length}개` : ""} · 아직 저장 안 함</p>
              {imported.warnings.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[#7a2e14]">{imported.warnings.map((w, i) => (
                <li key={i}>{w.text}{w.field && <>{" "}{visited.includes(i) && <span className="text-[#2f5a2f]">✓ 확인함 </span>}<button type="button" aria-label={`확인할 것 ${i + 1} ${visited.includes(i) ? "다시 가기" : "고치러 가기"}`} onClick={() => { setTab("edit"); setFocusField(w.field!); setVisited((v) => (v.includes(i) ? v : [...v, i])); }} className="min-h-11 px-1 text-[#7a4a1d] underline">{visited.includes(i) ? "다시 가기" : "고치러 가기"}</button></>}</li>
              ))}</ul>}
              <p className="mt-2 text-[13px] text-[#5c4a39]">채운 항목: {imported.filled.join(" · ")}</p>
            </>
          )}
          <div className="mt-1 flex flex-wrap gap-x-4">
            {imported.prev && <button type="button" onClick={() => { setF(imported.prev!); setImported(null); }} className={`${btnText} px-0`}>불러오기 전으로 되돌리기</button>}
            <button type="button" onClick={() => setImported(null)} className={`${btnText} px-0`}>안내 닫기</button>
          </div>
        </div>
      )}

      {dragging && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-xl border-4 border-dashed border-[#f6dcb8] bg-[#2d2017]/55">
          <p className="rounded-lg bg-[#2d2017] px-8 py-6 text-lg font-semibold text-[#f6dcb8]">놓으면 입력칸을 채워요 · 저장은 하지 않아요</p>
        </div>
      )}
      <div className="mt-4 flex gap-1 lg:hidden" role="group" aria-label="편집 보기">
        {(["edit", "preview"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}
            className={`min-h-11 flex-1 rounded border border-[#3e2a1e]/30 text-sm ${tab === t ? "bg-[#2d2017] text-[#f4f1ea]" : "text-[#3e2a1e]"}`}>{t === "edit" ? "입력" : "미리보기"}</button>
        ))}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div className={`space-y-5 ${tab === "preview" ? "hidden lg:block" : ""}`}>
          <Fields f={f} set={set} isNew={isNew} published={!neverPublished} items={items} selfId={article?.id ?? null} categories={categories}
            figures={WIKI_FIGURES ? <FiguresField figures={f.figures} set={(v) => set("figures", v)} files={figFiles} failed={figFailed} onRetry={loadFigures} toc={md.toc} /> : null} />
        </div>
        <section aria-label="미리보기" data-preview className={`${tab === "edit" ? "hidden lg:block" : ""} min-w-0 rounded border border-[#3e2a1e]/15 bg-[#f4f1ea]`}>
          <p className="px-4 pt-3 text-xs text-[#5c4a39]">미리보기 · 공개하면 ‘개정판 {(article?.revisions[0]?.revNo ?? 0) + 1}’로 이렇게 보여요. 링크는 여기서 열리지 않아요.</p>
          <PreviewFrame><WikiArticleDoc a={doc} body={md.body} toc={md.toc} preview /></PreviewFrame>
        </section>
      </div>

      {article && article.revisions.length > 0 && (
        <Revisions article={article} dirty={dirty} busy={busy} categories={categories} items={items}
          onRestore={async (revNo) => {
            setBusy(true); setError("");
            try { adopt(await wikiAdminApi.restore(article.id, revNo, article.version)); setBand({ kind: "ok", text: `개정판 ${revNo}의 내용을 초안으로 불러왔어요. 공개하려면 ‘공개하기’를 누르세요.` }); setDialog(null); }
            catch (e) { setDialog(null); fail(e); } finally { setBusy(false); }
          }} open={dialog === "revision"} setOpen={(o) => setDialog(o ? "revision" : null)} />
      )}

      {(article?.status === "PUBLISHED" || (article?.status === "DRAFT" && neverPublished)) && (
        <section aria-labelledby="wk-manage" className="mt-6 border-t border-dashed border-[#3e2a1e]/30 pt-4">
          <h2 id="wk-manage" className="text-sm font-semibold text-[#3e2a1e]">문서 관리</h2>
          {article.status === "PUBLISHED" ? (
            <p className="mt-1 text-sm text-[#4a3a2e]">공개를 멈추려면 보관하세요. 내용과 이력은 남고, 나중에 다시 공개할 수 있어요.
              <button type="button" onClick={() => setDialog("archive")} disabled={busy} className="ml-1 min-h-11 rounded px-2 text-sm text-[#9a3b1f] underline">보관…</button></p>
          ) : (
            <p className="mt-1 text-sm text-[#4a3a2e]">한 번도 공개하지 않은 초안은 지울 수 있어요.
              <button type="button" onClick={() => setDialog("delete")} disabled={busy} className="ml-1 min-h-11 rounded px-2 text-sm text-[#9a3b1f] underline">삭제…</button></p>
          )}
        </section>
      )}
      <div aria-hidden className="h-20 lg:hidden" />

      <PublishDialog open={dialog === "publish"} onClose={() => setDialog(null)} onFix={(field) => { setDialog(null); setTab("edit"); setFocusField(field); }} f={f} article={article} dirty={dirty} checks={checks}
        onPublish={async (key, reason, requestIds) => {
          setBusy(true); setError("");
          try {
            let a = article;
            if (!a || dirty) { a = await persist(wikiAdminApi, article ? { article, form: saved } : null, f); adopt(a); }
            const done = await wikiAdminApi.publish(a.id, key, { version: a.version, reason: reason.trim(), correctionRequestIds: requestIds });
            adopt(done); setDialog(null); refreshCatalog();
            await refreshPublic(`‘개정판 ${done.published?.revNo}’ 공개 완료.${requestIds.length ? ` 요청 ${requestIds.map((r) => `#${r}`).join(", ")}은 요청자에게 ‘반영됨’으로 보여요.` : ""}`);
            return null;
          } catch (e) {
            return dialogFail(e);
          } finally { setBusy(false); }
        }} busy={busy} />

      {article && (
        <AdminDialog open={dialog === "archive"} onClose={() => setDialog(null)} labelledBy="wk-arc-title">
          <ArchiveBody article={article} busy={busy} onCancel={() => setDialog(null)} onArchive={async (reason) => {
            setBusy(true);
            try { adopt(await wikiAdminApi.archive(article.id, article.version, reason.trim())); setDialog(null); refreshCatalog(); await refreshPublic("문서를 보관했어요. 방문자에게는 이제 ‘문서를 찾을 수 없어요’가 보여요."); return null; }
            catch (e) { return dialogFail(e); }
            finally { setBusy(false); }
          }} />
        </AdminDialog>
      )}

      {article && (
        <AdminDialog open={dialog === "delete"} onClose={() => setDialog(null)} labelledBy="wk-del-title">
          <h2 id="wk-del-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">이 초안을 지울까요?</h2>
          <p className="mt-2 text-sm text-[#4a3a2e]">한 번도 공개하지 않은 초안이라 완전히 지워져요. 되돌릴 수 없어요.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" data-autofocus onClick={() => setDialog(null)} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">취소</button>
            <button type="button" disabled={busy} className={btnDanger} onClick={async () => {
              setBusy(true);
              try { await wikiAdminApi.remove(article.id, article.version); dropStash(sessionStorage, article.id); setSaved(f); setDialog(null); router.push("/admin/wiki"); }
              catch (e) { setDialog(null); fail(e); } finally { setBusy(false); }
            }}>지우기</button>
          </div>
        </AdminDialog>
      )}
    </AdminWikiPage>
  );
}

function Fields({ f, set, isNew, published, items, selfId, categories, figures }: {
  f: EditorForm; set: <K extends keyof EditorForm>(k: K, v: EditorForm[K]) => void; isNew: boolean; published: boolean;
  items: ListItem[]; selfId: number | null; categories: Category[]; figures: ReactNode;
}) {
  const [alias, setAlias] = useState("");
  const [find, setFind] = useState("");
  const aliasDup = !!alias.trim() && [...f.aliases, f.titleKo, f.titleEn].some((x) => x.trim().toLowerCase() === alias.trim().toLowerCase());
  const setSource = (i: number, k: keyof EditorForm["sources"][number], v: string) => set("sources", f.sources.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  const matches = find.trim() ? items.filter((x) => x.id !== selfId && !f.related.some((r) => r.articleId === x.id) && x.status !== "ARCHIVED"
    && (x.titleKo.includes(find.trim()) || x.slug.includes(find.trim().toLowerCase()))).slice(0, 8) : [];
  const move = (i: number, d: -1 | 1) => { const r = [...f.related]; [r[i], r[i + d]] = [r[i + d], r[i]]; set("related", r); };
  const label = "text-sm font-semibold text-[#3e2a1e]";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>제목(한) <span className="font-normal text-[#9a3b1f]">필수</span><input id="wk-title" className="wk-field mt-1 text-base font-normal" value={f.titleKo} maxLength={100} onChange={(e) => set("titleKo", e.target.value)} /></label>
        <label className={label}>제목(영)<input id="wk-title-en" className="wk-field mt-1 text-base font-normal" value={f.titleEn} maxLength={120} onChange={(e) => set("titleEn", e.target.value)} /></label>
      </div>
      <div>
        <p id="wk-alias-label" className={label}>별칭 <span className="font-normal text-[#5c4a39]">검색에 쓰는 다른 표기 · 다른 문서가 쓰는 표기면 저장할 때 알려 드려요</span></p>
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {f.aliases.map((a) => (
            <li key={a} className="wk-chip pr-0.5">{a}
              <button type="button" aria-label={`별칭 ${a} 삭제`} onClick={() => set("aliases", f.aliases.filter((x) => x !== a))} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#9a3b1f] hover:bg-[#9a3b1f]/10">×</button>
            </li>
          ))}
        </ul>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (alias.trim() && !aliasDup) { set("aliases", [...f.aliases, alias.trim()]); setAlias(""); } }}>
          <label htmlFor="wk-alias" className="sr-only">별칭 추가</label>
          <input id="wk-alias" className="wk-field" value={alias} maxLength={100} onChange={(e) => setAlias(e.target.value)} placeholder="예: 싱몰" aria-describedby="wk-alias-err" aria-invalid={aliasDup} />
          <button type="submit" disabled={!alias.trim() || aliasDup} className="min-h-11 shrink-0 rounded border border-[#3e2a1e]/40 px-3 text-sm text-[#3e2a1e]">추가</button>
        </form>
        <p id="wk-alias-err" className="mt-1 text-xs text-[#9a3b1f]">{aliasDup ? "이 문서의 제목이나 별칭에 이미 있어요." : ""}</p>
      </div>
      <label className={`block ${label}`}>요약 <span className="font-normal text-[#9a3b1f]">공개하려면 필수</span> <span className="font-normal text-[#5c4a39]">검색 결과 설명으로도 쓰여요 · {f.summary.length}/300</span>
        <textarea id="wk-summary" rows={2} maxLength={300} className="wk-field mt-1 font-normal" value={f.summary} onChange={(e) => set("summary", e.target.value)} />
      </label>
      <div>
        <label htmlFor="wk-md" className={`block ${label}`}>본문 <span className="font-normal text-[#5c4a39]">Markdown · {f.bodyMd.length.toLocaleString()}/60,000</span></label>
        <textarea id="wk-md" rows={14} maxLength={60000} className="wk-field mt-1 font-mono text-[13px]" value={f.bodyMd} onChange={(e) => set("bodyMd", e.target.value)} />
        <details className="wk-toc mt-1 rounded border border-[#3e2a1e]/15 text-sm text-[#4a3a2e]">
          <summary className="flex min-h-11 cursor-pointer items-center px-3">쓸 수 있는 문법</summary>
          <ul className="list-disc space-y-0.5 px-8 pb-3">
            <li><code>## 소제목</code>(목차에 들어가요), <code>**굵게**</code>, <code>- 목록</code>, <code>&gt; 인용</code>, 표</li>
            <li>각주 <code>문장.[^1]</code>와 맨 아래 <code>[^1]: 설명</code></li>
            <li>링크 <code>[피트](/wiki/peat)</code> — 공개된 문서만 연결돼요. 바깥 링크는 https://로</li>
            <li>HTML과 이미지는 쓸 수 없어요</li>
          </ul>
        </details>
      </div>
      <fieldset id="wk-sources" className="rounded border border-[#3e2a1e]/20 p-3">
        <legend className="px-1 text-sm font-semibold text-[#3e2a1e]">출처 <span className="font-normal text-[#9a3b1f]">공개하려면 1건 이상</span></legend>
        <ol className="space-y-3">
          {f.sources.map((s, i) => (
            <li key={i} className="rounded border border-[#3e2a1e]/15 bg-white/50 p-2">
              <div className="flex items-center justify-between"><span className="text-sm font-semibold text-[#3e2a1e]">[{i + 1}]</span>
                <button type="button" onClick={() => set("sources", f.sources.filter((_, j) => j !== i))} className="min-h-11 px-2 text-sm text-[#9a3b1f] underline">출처 {i + 1} 삭제</button></div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-[#3e2a1e]">제목<input id={`wk-src-${i}-title`} className="wk-field mt-0.5" value={s.title} maxLength={200} onChange={(e) => setSource(i, "title", e.target.value)} /></label>
                <label className="text-xs text-[#3e2a1e]">발행처<input id={`wk-src-${i}-publisher`} className="wk-field mt-0.5" value={s.publisher} maxLength={100} onChange={(e) => setSource(i, "publisher", e.target.value)} /></label>
                <label className="text-xs text-[#3e2a1e] sm:col-span-2">주소(URL)<input id={`wk-src-${i}-url`} type="url" className="wk-field mt-0.5" value={s.url} maxLength={500} onChange={(e) => setSource(i, "url", e.target.value)} placeholder="https://" /></label>
                <label className="text-xs text-[#3e2a1e]">종류<select id={`wk-src-${i}-kind`} className="wk-field mt-0.5" value={s.kind} onChange={(e) => setSource(i, "kind", e.target.value)}><option value="">종류 선택 (권장)</option>{SOURCE_KIND_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="text-xs text-[#3e2a1e]">확인일<input id={`wk-src-${i}-date`} type="date" className="wk-field mt-0.5" value={s.checkedAt} onChange={(e) => setSource(i, "checkedAt", e.target.value)} /></label>
              </div>
              {s.title.trim() && sourceGaps(s) && (
                <p className="mt-1 text-xs text-[#7a4a1d]"><span aria-hidden="true">⚠ </span><span className="sr-only">주의: </span>{sourceGaps(s)} 비어 있어요. 공개는 할 수 있지만, 주소·확인일·종류가 있어야 독자가 출처를 믿고 직접 확인할 수 있어요.</p>
              )}
            </li>
          ))}
        </ol>
        <button id="wk-source-add" type="button" onClick={() => set("sources", [...f.sources, { title: "", publisher: "", url: "", kind: "", checkedAt: today() }])} className={`mt-2 ${btnText}`}>+ 출처 추가 (확인일은 오늘로 채워져요)</button>
      </fieldset>
      {figures}
      <details open={isNew} className="wk-toc rounded border border-[#3e2a1e]/20">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold text-[#3e2a1e]">공개 설정 (주소·유형·분야·검색 설명·관련 문서·안내 카드)</summary>
        <div className="space-y-3 px-3 pb-3">
          <div className="text-sm text-[#3e2a1e]">
            <label htmlFor="wk-slug">주소(슬러그) <span className="text-[#9a3b1f]">필수</span></label>
            <div className="mt-1 flex gap-2">
              <input id="wk-slug" className="wk-field font-mono" value={f.slug} maxLength={80} onChange={(e) => set("slug", e.target.value)} placeholder="영문 소문자·숫자와 - 만" aria-describedby="wk-slug-help" />
              {f.titleEn && <button type="button" onClick={() => set("slug", slugFromEnglish(f.titleEn))} className="min-h-11 shrink-0 rounded border border-[#3e2a1e]/40 px-3 text-sm">영문 제목에서 만들기</button>}
            </div>
            <span id="wk-slug-help" className="mt-1 block text-xs text-[#5c4a39]">/wiki/{f.slug || "…"}{published ? " · 공개된 적이 있어 바꾸면 옛 주소는 새 주소로 자동 연결돼요" : ""}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm text-[#3e2a1e]">유형<select id="wk-type" className="wk-field mt-1" value={f.type} onChange={(e) => set("type", e.target.value as EditorForm["type"])}>{TYPE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="text-sm text-[#3e2a1e]">분야 <span className="text-[#9a3b1f]">필수</span>
              <select id="wk-cat" className="wk-field mt-1" value={f.categoryCode} onChange={(e) => set("categoryCode", e.target.value)}>
                <option value="" disabled>선택</option>{categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm text-[#3e2a1e]">검색 설명 (선택, 160자 · 비우면 요약을 써요) · {f.seoDescription.length}/160<input id="wk-seo" className="wk-field mt-1" maxLength={160} value={f.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} /></label>
          <div className="text-sm text-[#3e2a1e]">
            <p id="wk-rel-label">관련 문서 (최대 8 · 공개 화면에는 공개된 문서만 보여요)</p>
            <ol className="mt-1 space-y-2">
              {f.related.map((r, i) => {
                const x = items.find((it) => it.id === r.articleId);
                return (
                  <li key={r.articleId} className="rounded border border-[#3e2a1e]/15 bg-white/50 p-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-semibold">{x?.titleKo ?? `문서 #${r.articleId}`}</span>
                      {x && x.status !== "PUBLISHED" && <span className="wk-chip">{STATUS_LABEL(x)} · 공개 화면에 안 보임</span>}
                      <span className="ml-auto flex">
                        <button type="button" aria-label={`${x?.titleKo ?? r.articleId} 위로`} disabled={i === 0} onClick={() => move(i, -1)} className="h-11 w-11">↑</button>
                        <button type="button" aria-label={`${x?.titleKo ?? r.articleId} 아래로`} disabled={i === f.related.length - 1} onClick={() => move(i, 1)} className="h-11 w-11">↓</button>
                        <button type="button" onClick={() => set("related", f.related.filter((y) => y.articleId !== r.articleId))} className="min-h-11 px-2 text-[#9a3b1f] underline">빼기</button>
                      </span>
                    </div>
                    <label className="mt-1 block text-xs text-[#5c4a39]">왜 관련인지 한 줄 (선택, 60자)<input className="wk-field mt-0.5" maxLength={60} value={r.note} onChange={(e) => set("related", f.related.map((y) => (y.articleId === r.articleId ? { ...y, note: e.target.value } : y)))} /></label>
                  </li>
                );
              })}
            </ol>
            {f.related.length < 8 && (
              <>
                <label htmlFor="wk-rel-find" className="mt-2 block text-xs text-[#5c4a39]">문서 이름이나 주소로 찾아 추가</label>
                <input id="wk-rel-find" className="wk-field mt-0.5" value={find} onChange={(e) => setFind(e.target.value)} />
                {find.trim() && (
                  <ul className="mt-1 rounded border border-[#3e2a1e]/15 bg-white/70">
                    {matches.map((x) => (
                      <li key={x.id}><button type="button" onClick={() => { set("related", [...f.related, { articleId: x.id, note: "" }]); setFind(""); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-left hover:bg-[#3e2a1e]/5">
                        <span>{x.titleKo}</span><span className="font-mono text-xs text-[#5c4a39]">{x.slug}</span>{x.status !== "PUBLISHED" && <span className="wk-chip">{STATUS_LABEL(x)}</span>}<span className="ml-auto text-[#7a4a1d] underline">추가</span></button></li>
                    ))}
                    {!matches.length && <li className="px-3 py-2 text-xs text-[#5c4a39]">맞는 문서가 없어요.</li>}
                  </ul>
                )}
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm text-[#3e2a1e]">처음이라면 순서 (선택 · 비우면 제외)<input type="number" min={1} max={99} className="wk-field mt-1" value={f.featuredRank ?? ""} onChange={(e) => set("featuredRank", e.target.value ? Number(e.target.value) : null)} /></label>
            <label className="text-sm text-[#3e2a1e]">최종 검토일<input id="wk-reviewed" type="date" className="wk-field mt-1" value={f.reviewedAt} onChange={(e) => set("reviewedAt", e.target.value)} /></label>
          </div>
          <div className="grid gap-2 sm:grid-cols-[12rem_1fr]">
            <label className="text-sm text-[#3e2a1e]">이어서 해 보기<select id="wk-cta" className="wk-field mt-1" value={f.ctaCode} onChange={(e) => set("ctaCode", e.target.value)}>{CTA_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            {f.ctaCode && <label className="text-sm text-[#3e2a1e]">안내 문구 (120자)<input id="wk-cta-text" className="wk-field mt-1" maxLength={120} value={f.ctaText} onChange={(e) => set("ctaText", e.target.value)} /></label>}
          </div>
        </div>
      </details>
    </>
  );
}

function PublishDialog({ open, onClose, onFix, f, article, dirty, checks, onPublish, busy }: {
  open: boolean; onClose: () => void; onFix: (field: string) => void; f: EditorForm; article: AdminArticle | null; dirty: boolean; checks: Check[];
  onPublish: (key: string, reason: string, requestIds: number[]) => Promise<string | null>; busy: boolean;
}) {
  return (
    <AdminDialog open={open} onClose={onClose} labelledBy="wk-pub-title">
      {/* Remounted on every open: the reason starts empty (only a first publish says "첫 공개"), requests start unchecked, a new retry key. */}
      <PublishBody f={f} article={article} dirty={dirty} checks={checks} onPublish={onPublish} busy={busy} onClose={onClose} onFix={onFix} />
    </AdminDialog>
  );
}

function PublishBody({ f, article, dirty, checks, onPublish, busy, onClose, onFix }: {
  f: EditorForm; article: AdminArticle | null; dirty: boolean; checks: Check[];
  onPublish: (key: string, reason: string, requestIds: number[]) => Promise<string | null>; busy: boolean; onClose: () => void; onFix: (field: string) => void;
}) {
  const warnings = sourceWarnings(f);
  const [key] = useState(newKey);
  const first = !article?.firstPublishedAt;
  const [reason, setReason] = useState(first ? "첫 공개" : "");
  const [reqs, setReqs] = useState<number[]>([]);
  const [err, setErr] = useState("");
  const nextRev = (article?.revisions[0]?.revNo ?? 0) + 1;
  const ready = checks.every((c) => c.ok);
  const pending = article?.pendingRequests ?? [];
  const same = article?.status === "PUBLISHED" && !article.hasUnpublishedChanges && !dirty;
  const can = ready && !!reason.trim() && !busy && !same;
  return (
    <>
      <h2 id="wk-pub-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">공개하기</h2>
      <p className="mt-1 text-sm text-[#4a3a2e]">{same ? `공개 중인 개정판 ${article?.published?.revNo}과 내용이 같아요. 고친 뒤 공개하세요.`
        : `${dirty ? "지금 입력을 먼저 저장한 뒤 " : "지금 초안이 "}‘개정판 ${nextRev}’로 공개돼요. 독자에게는 ‘개정판 ${nextRev}’로 보이고, 공개 화면은 바로 갱신돼요.`}</p>
      <ul aria-label="공개 전 점검" className="mt-3 space-y-0.5 text-sm">
        {checks.map((c) => (
          <li key={c.label} className={c.ok ? "text-[#2f5a2f]" : "font-semibold text-[#9a3b1f]"}>{c.ok ? "✓" : "✗"} {c.label}
            {!c.ok && <>{" — 고쳐야 공개할 수 있어요 "}<button type="button" aria-label={`${c.label} 고치러 가기`} onClick={() => onFix(c.field)} className="min-h-11 px-1 font-normal text-[#7a4a1d] underline">고치러 가기</button></>}</li>
        ))}
        {warnings.map((w) => <li key={w.text} className="text-[#7a4a1d]">⚠ {w.text} — 공개할 수 있지만 독자가 확인하기 어려워요 <button type="button" aria-label={`출처 ${w.n} 채우러 가기`} onClick={() => onFix(w.field)} className="min-h-11 px-1 underline">채우러 가기</button></li>)}
      </ul>
      <label className="mt-4 block text-sm text-[#3e2a1e]">변경 사유 (필수, 300자) <span className="text-[#5c4a39]">공개 이력에 남아요</span>
        <input data-autofocus className="wk-field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 셰리 종류별 차이 설명 추가" maxLength={300} />
      </label>
      {pending.length > 0 && (
        <fieldset className="mt-4 rounded border border-[#e0a35c] bg-[#f3e2c7] p-3">
          <legend className="px-1 text-sm font-semibold text-[#5a3410]">반영 대기 요청 {pending.length}건</legend>
          <p className="text-sm text-[#5a3410]">이번 공개에서 고친 내용이면 체크하세요. 체크하지 않으면 요청은 계속 ‘반영 대기’에 남아요.</p>
          {pending.map((r) => (
            <label key={r.id} className="mt-1 flex min-h-11 items-center gap-2 text-sm text-[#3e2a1e]">
              <input type="checkbox" className="h-6 w-6 shrink-0" checked={reqs.includes(r.id)} onChange={(e) => setReqs(e.target.checked ? [...reqs, r.id] : reqs.filter((x) => x !== r.id))} />
              #{r.id} {r.status === "PARTIALLY_ACCEPTED" ? "(일부 수락) " : ""}“{r.problem.slice(0, 60)}{r.problem.length > 60 ? "…" : ""}”
            </label>
          ))}
        </fieldset>
      )}
      {!can && !busy && !same && <p className="mt-3 text-sm text-[#5c4a39]">{ready ? "변경 사유를 쓰면 공개할 수 있어요." : "✗ 표시를 고치면 공개할 수 있어요."}</p>}
      {err && <p role="alert" className="mt-3 text-sm text-[#9a3b1f]">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">취소</button>
        <button type="button" disabled={!can} onClick={async () => { setErr(""); setErr((await onPublish(key, reason, reqs)) ?? ""); }} className={btnPrimary}>{busy ? "공개하는 중…" : `개정판 ${nextRev} 공개`}</button>
      </div>
    </>
  );
}

function ArchiveBody({ article, busy, onCancel, onArchive }: { article: AdminArticle; busy: boolean; onCancel: () => void; onArchive: (reason: string) => Promise<string | null> }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  return (
    <>
      <h2 id="wk-arc-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">이 문서를 보관할까요?</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#4a3a2e]">
        <li>방문자는 이 문서를 볼 수 없게 되고, 주소로 들어오면 ‘문서를 찾을 수 없어요’ 화면이 나와요.</li>
        <li>구글·네이버 검색 결과에서도 며칠~몇 주에 걸쳐 사라져요.</li>
        <li>내용과 공개 이력은 지워지지 않아요. ‘보관 해제’ 뒤 다시 공개할 수 있어요.</li>
      </ul>
      {article.linkedFrom.length > 0 && (
        <p className="mt-3 rounded bg-[#f3e2c7] px-3 py-2 text-sm text-[#5a3410]">이 문서를 관련 문서나 본문 링크로 연결한 공개 문서 {article.linkedFrom.length}개: {article.linkedFrom.map((l, i) => (
          <span key={l.id}>{i > 0 && ", "}<a href={`/admin/wiki/${l.id}`} target="_blank" rel="noopener noreferrer" className="underline">{l.titleKo}<span className="sr-only">(새 창)</span></a></span>
        ))} — 보관하면 관련 문서 목록에서 빠지고, 본문 링크는 404로 가요.</p>
      )}
      <label className="mt-4 block text-sm text-[#3e2a1e]">보관 사유 (필수, 300자)<input data-autofocus className="wk-field mt-1" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></label>
      {!reason.trim() && <p className="mt-2 text-sm text-[#5c4a39]">보관 사유를 쓰면 보관할 수 있어요.</p>}
      {err && <p role="alert" className="mt-2 text-sm text-[#9a3b1f]">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">취소</button>
        <button type="button" disabled={!reason.trim() || busy} onClick={async () => setErr((await onArchive(reason)) ?? "")} className={btnDanger}>{busy ? "보관하는 중…" : "보관하고 공개 중단"}</button>
      </div>
    </>
  );
}

function Revisions({ article, dirty, busy, categories, items, onRestore, open, setOpen }: {
  article: AdminArticle; dirty: boolean; busy: boolean; categories: Category[]; items: ListItem[];
  onRestore: (revNo: number) => void; open: boolean; setOpen: (o: boolean) => void;
}) {
  const [view, setView] = useState<{ rev: AdminRevision | null; revNo: number; failed: boolean }>({ rev: null, revNo: 0, failed: false });
  const show = (revNo: number) => {
    setView({ rev: null, revNo, failed: false }); setOpen(true);
    wikiAdminApi.revision(article.id, revNo).then((rev) => setView({ rev, revNo, failed: false })).catch(() => setView({ rev: null, revNo, failed: true }));
  };
  const form = view.rev ? fromRevision(view.rev, fromArticle(article)) : null;
  // A revision's figures carry their own size, so its preview needs no list.
  const revFiles: FigureFile[] = (view.rev?.figures ?? []).map((x) => ({ file: x.file, format: "", width: x.width, height: x.height }));
  const md = form ? renderWikiMarkdown(form.bodyMd, WIKI_FIGURES ? previewFigures(form.figures, revFiles) : []) : null;
  return (
    <section aria-labelledby="wk-rev" className="mt-6 border-t border-dashed border-[#3e2a1e]/30 pt-4">
      <h2 id="wk-rev" className="text-sm font-semibold text-[#3e2a1e]">공개 이력</h2>
      <ul className="mt-1 text-sm text-[#4a3a2e]">
        {article.revisions.map((r) => (
          <li key={r.revNo} className="flex flex-wrap items-center gap-x-2">
            개정판 {r.revNo} · {day(r.createdAt)} · “{r.reason}”{article.published?.revNo === r.revNo && <span className="wk-chip">공개 중</span>}
            <button type="button" onClick={() => show(r.revNo)} className={btnText}>개정판 {r.revNo} 보기</button>
          </li>
        ))}
      </ul>
      <AdminDialog open={open} onClose={() => setOpen(false)} labelledBy="wk-revview-title">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="wk-revview-title" className="wk-serif text-lg font-bold text-[#3e2a1e]">개정판 {view.revNo}</h2>
          {view.rev && <span className="text-sm text-[#5c4a39]">{day(view.rev.createdAt)} · “{view.rev.reason}”</span>}
        </div>
        {view.failed && <p role="alert" className="mt-3 text-sm text-[#9a3b1f]">불러오지 못했어요. 닫고 다시 눌러 주세요.</p>}
        {!view.rev && !view.failed && <p role="status" className="mt-3 text-sm">불러오는 중…</p>}
        {form && md && (
          <div data-preview className="mt-3 max-h-[60vh] overflow-y-auto rounded border border-[#3e2a1e]/15 bg-[#f4f1ea]">
            <PreviewFrame><WikiArticleDoc a={{ ...previewData(form, article, items, categories, revFiles), revisionNo: view.revNo }} body={md.body} toc={md.toc} preview /></PreviewFrame>
          </div>
        )}
        {dirty && <p className="mt-3 text-sm text-[#5c4a39]">저장하지 않은 입력이 있어 초안으로 불러올 수 없어요. 먼저 저장하거나 되돌리세요.</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" data-autofocus onClick={() => setOpen(false)} className="min-h-11 rounded px-4 text-sm text-[#3e2a1e]">닫기</button>
          <button type="button" disabled={!view.rev || dirty || busy} onClick={() => onRestore(view.revNo)} className={btnPrimary}>초안으로 불러오기</button>
        </div>
        <p className="mt-2 text-xs text-[#5c4a39]">불러오면 지금 초안이 이 개정판 내용으로 바뀌어요. 공개 화면은 ‘공개하기’ 전까지 그대로예요.</p>
      </AdminDialog>
    </section>
  );
}

function ConflictBanner({ form, articleId, categories, onReload }: { form: EditorForm; articleId: number; categories: Category[]; onReload: () => void }) {
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const copy = async () => {
    const text = [`제목: ${form.titleKo} / ${form.titleEn}`, `별칭: ${form.aliases.join(", ")}`, `요약: ${form.summary}`,
      `주소: ${form.slug} · 분야: ${categories.find((c) => c.code === form.categoryCode)?.name ?? form.categoryCode}`,
      `관련 문서 설명: ${form.related.map((r) => r.note).filter(Boolean).join(" / ")}`, "", form.bodyMd, "", "출처:",
      ...form.sources.map((x) => `- ${x.title} · ${x.publisher} · ${x.url} · ${x.checkedAt}`)].join("\n");
    try { await navigator.clipboard.writeText(text); setCopied("ok"); }
    catch { setCopied("fail"); const md = document.getElementById("wk-md") as HTMLTextAreaElement | null; md?.focus(); md?.select(); }
  };
  return (
    <div role="alert" className="mb-3 rounded border border-[#e0a35c] bg-[#3a2410] p-3 text-sm text-[#f6dcb8]">
      <p>다른 곳에서 이 문서가 먼저 저장됐어요. 지금 입력한 내용은 그대로 두었어요. 최신 내용을 확인하고, 내 입력을 복사해 둔 뒤 최신 내용을 불러와 합쳐 주세요.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a href={`/admin/wiki/${articleId}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded border border-[#e0a35c] px-3 text-[#f6dcb8] underline">최신 내용 새 창에서 보기<span className="sr-only">(새 창)</span> ↗</a>
        <button type="button" onClick={copy} className="min-h-11 rounded bg-[#f6dcb8] px-3 font-semibold text-[#3a2410]">내 입력 복사</button>
        <button type="button" onClick={() => { if (window.confirm("최신 내용을 불러오면 지금 입력은 사라져요. 복사해 두었나요?")) onReload(); }} className="min-h-11 rounded border border-[#e0a35c] px-3 text-[#f6dcb8]">최신 내용 불러오기</button>
        <span role="status" className="self-center">{copied === "ok" ? "복사했어요." : copied === "fail" ? "복사가 막혔어요. 본문을 선택해 두었으니 Ctrl+C로 직접 복사하세요(제목·요약·출처는 각 칸에서)." : ""}</span>
      </div>
    </div>
  );
}
