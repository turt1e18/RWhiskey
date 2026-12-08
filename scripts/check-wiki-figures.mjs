// 위키 그림 검사기 (PLAN-WIKI-IMAGES 3-3-3). public/wiki-assets/의 파일과 목록 wiki-figures.json을 확인한다.
//   node scripts/check-wiki-figures.mjs               검사 1~7 (prebuild)
//   node scripts/check-wiki-figures.mjs --write       목록을 다시 만든 뒤 검사 (wiki:add가 부른다)
//   node scripts/check-wiki-figures.mjs --against origin/dev   검사 8(덮어쓰기)까지
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ASSET_DIR = resolve(fileURLToPath(new URL("../public/wiki-assets", import.meta.url)));
export const LIST_NAME = "wiki-figures.json";
export const NAME = /^[a-z0-9]+(-[a-z0-9]+)*\.(svg|png|webp)$/;
const LIMIT = { svg: 200 * 1024, png: 500 * 1024, webp: 500 * 1024 };
const LONG_SIDE = 1600;

const SVG_RULES = [
  [/<script\b/i, "<script>"],
  [/\son[a-z]+\s*=/i, "on* 속성"],
  [/<foreignObject\b/i, "<foreignObject>"],
  [/<!DOCTYPE|<!ENTITY/i, "DOCTYPE·엔티티"],
  [/@import/i, "@import"],
  [/javascript:/i, "javascript: 주소"],
  [/\b(?:xlink:)?href\s*=\s*["'](?!#)/i, "#로 시작하지 않는 href"],
  [/url\(\s*["']?(?!#)/i, "#로 시작하지 않는 url()"],
  [/<set\b|<animate\b[^>]*attributeName\s*=\s*["'](?:xlink:)?href/i, "href를 바꾸는 애니메이션"],
];

function svgInfo(text) {
  const root = text.replace(/^﻿?\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*/, "");
  for (const [re, label] of SVG_RULES) if (re.test(text)) return { error: [5, `금지 요소: ${label}`] };
  if (!/^<svg[\s>]/.test(root)) return { error: [2, "XML 루트가 svg가 아님"] };
  const vb = /<svg\b[^>]*\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(root);
  if (!vb || !(+vb[1] > 0) || !(+vb[2] > 0)) return { error: [4, "viewBox 없음"] };
  return { width: Math.round(+vb[1]), height: Math.round(+vb[2]) };
}

const isPng = (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const isWebp = (b) => b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";

/** One file → its list entry, or the first rule it breaks as [item number, message]. */
export async function inspect(dir, file) {
  if (!NAME.test(file)) return { error: [1, "이름은 소문자·숫자·하이픈 + .svg/.png/.webp"] };
  const format = file.slice(file.lastIndexOf(".") + 1);
  const buf = readFileSync(join(dir, file));
  if (buf.length > LIMIT[format]) return { error: [3, `용량 ${Math.ceil(buf.length / 1024)}KB > ${LIMIT[format] / 1024}KB`] };
  let size;
  if (format === "svg") {
    if (isPng(buf) || isWebp(buf)) return { error: [2, "SVG가 아닌 내용"] };
    size = svgInfo(buf.toString("utf8"));
    if (size.error) return size;
  } else {
    if (format === "png" ? !isPng(buf) : !isWebp(buf)) return { error: [2, `실제 형식이 ${format}가 아님`] };
    const meta = await sharp(buf).metadata();
    if (Math.max(meta.width, meta.height) > LONG_SIDE) return { error: [4, `긴 변 ${Math.max(meta.width, meta.height)}px > ${LONG_SIDE}px`] };
    if (meta.exif || meta.xmp) return { error: [6, "EXIF·XMP 메타데이터가 남아 있음(npm run wiki:add로 다시 만드세요)"] };
    size = { width: meta.width, height: meta.height };
  }
  return { entry: { file, format, width: size.width, height: size.height, bytes: buf.length, sha256: createHash("sha256").update(buf).digest("hex") } };
}

export function figureFiles(dir) {
  return readdirSync(dir).filter((f) => f !== LIST_NAME && statSync(join(dir, f)).isFile()).sort();
}

/** Every problem found, each as { item, file, message }, and the list the folder should have. */
export async function checkFigures(dir = ASSET_DIR, { against, write = false, readRef = gitShow } = {}) {
  const errors = [];
  const list = [];
  for (const file of figureFiles(dir)) {
    const r = await inspect(dir, file);
    if (r.error) errors.push({ item: r.error[0], file, message: r.error[1] });
    else list.push(r.entry);
  }
  const listPath = join(dir, LIST_NAME);
  const fresh = JSON.stringify(list, null, 2) + "\n";
  if (write && errors.length === 0) writeFileSync(listPath, fresh);
  let committed = null;
  try { committed = readFileSync(listPath, "utf8"); } catch { /* 목록 없음 */ }
  if (errors.length) { /* 파일부터 고친 뒤 목록을 본다 */ }
  else if (committed === null) errors.push({ item: 7, file: LIST_NAME, message: "목록 파일이 없음(npm run wiki:check -- --write)" });
  else if (committed.replace(/\r\n/g, "\n") !== fresh) {
    errors.push({ item: 7, file: LIST_NAME, message: "목록이 실제 파일과 다름(손으로 고치지 말고 npm run wiki:check -- --write)" });
  }
  if (against) {
    const old = readRef(against);
    for (const prev of old ?? []) {
      const now = list.find((e) => e.file === prev.file);
      if (now && now.sha256 !== prev.sha256) errors.push({ item: 8, file: prev.file, message: `${against}의 같은 이름 파일과 내용이 다름(-v2처럼 새 이름으로)` });
    }
  }
  return { errors, list };
}

function gitShow(ref) {
  try {
    return JSON.parse(execFileSync("git", ["show", `${ref}:public/wiki-assets/${LIST_NAME}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch {
    return null; // 그 브랜치에 아직 목록이 없음
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--against");
  const { errors, list } = await checkFigures(ASSET_DIR, { write: args.includes("--write"), against: at >= 0 ? args[at + 1] : undefined });
  for (const e of errors) console.error(`[검사 ${e.item}] ${e.file}: ${e.message}`);
  if (errors.length) process.exit(1);
  console.log(`위키 그림 ${list.length}개 검사 통과`);
}
