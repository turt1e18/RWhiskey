// 위키 그림 추가 (PLAN-WIKI-IMAGES 3-3-2). npm run wiki:add -- <파일> [--name 새-이름]
// 사진(JPG·WebP 등): EXIF 방향 회전 → 메타데이터 제거 → sRGB → 긴 변 1600px 이하 → WebP q80(500KB 넘으면 q70, 그래도 넘으면 1280px).
// PNG: 1600px 이하, 메타데이터 제거. SVG: 그대로 복사(검사기가 안전 검사). HEIC: 안내 후 멈춤.
import { copyFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ASSET_DIR, NAME, checkFigures } from "./check-wiki-figures.mjs";

export const HEIC_MESSAGE = "HEIC는 바로 변환할 수 없어요. 사진 앱에서 JPG로 내보낸 뒤 그 JPG로 다시 실행하세요.";
const MAX_BYTES = 500 * 1024;

const slugName = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function normalizePhoto(input) {
  const encode = (side, quality) => sharp(input).rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").webp({ quality }).toBuffer();
  let out = await encode(1600, 80);
  if (out.length > MAX_BYTES) out = await encode(1600, 70);
  if (out.length > MAX_BYTES) out = await encode(1280, 70);
  return out;
}

/** Writes the normalized file into dir and returns its name. Throws with a Korean message the CLI prints as is. */
export async function addFigure(src, { name, dir = ASSET_DIR } = {}) {
  const ext = extname(src).toLowerCase();
  if (ext === ".heic" || ext === ".heif") throw new Error(HEIC_MESSAGE);
  const kind = ext === ".svg" ? "svg" : ext === ".png" ? "png" : "webp";
  const file = `${name ?? slugName(basename(src, extname(src)))}.${kind}`;
  if (!NAME.test(file)) throw new Error(`파일 이름 "${file}"을 쓸 수 없어요. --name 으로 소문자·숫자·하이픈 이름을 주세요.`);
  const target = join(dir, file);
  if (existsSync(target)) throw new Error(`"${file}"이 이미 있어요. 고친 그림이면 ${file.replace(/\.(\w+)$/, "-v2.$1")}처럼 새 이름을 쓰세요.`);
  if (kind === "svg") copyFileSync(src, target);
  else if (kind === "png") {
    await sharp(readFileSync(src)).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb").png({ compressionLevel: 9 }).toFile(target);
  } else writeFileSync(target, await normalizePhoto(readFileSync(src)));
  return file;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--name");
  const src = args.find((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1));
  if (!src) { console.error("사용법: npm run wiki:add -- <파일> [--name 새-이름]"); process.exit(1); }
  try {
    const file = await addFigure(src, { name: at >= 0 ? args[at + 1] : undefined });
    const { errors } = await checkFigures(ASSET_DIR, { write: true });
    for (const e of errors) console.error(`[검사 ${e.item}] ${e.file}: ${e.message}`);
    if (errors.length) { unlinkSync(join(ASSET_DIR, file)); console.error(`${file}을 넣지 않았어요.`); process.exit(1); }
    console.log(`추가함: public/wiki-assets/${file} (목록 갱신)`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
