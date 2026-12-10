// 검사기·정규화 자체 시험 (TEST_PLAN-WIKI-W11 F-1·F-2). 시험 파일은 임시 폴더에 만든다.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { checkFigures } from "./check-wiki-figures.mjs";
import { HEIC_MESSAGE, addFigure } from "./wiki-add.mjs";

sharp.cache(false); // Windows: 캐시가 파일을 잡고 있으면 임시 폴더를 못 지운다

const GOOD_SVG = '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 180"><defs><linearGradient id="g"/></defs>'
  + '<rect fill="url(#g)" width="10" height="10"/><use href="#g"/></svg>';
const svg = (inner, attrs = 'viewBox="0 0 10 10"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`;
const png = (w = 40, h = 20) => sharp({ create: { width: w, height: h, channels: 3, background: "#c58a3d" } }).png().toBuffer();

function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), "wiki-fig-"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}

async function errorsOf(files, opts = {}) {
  const dir = folder(files);
  try {
    await checkFigures(dir, { write: true });                       // 목록을 맞춘 뒤 파일 규칙만 본다
    return (await checkFigures(dir, opts)).errors.map((e) => `${e.item}:${e.file}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("F-1 정상 묶음은 통과하고 목록에 크기·해시가 적힌다", async () => {
  const dir = folder({ "cask-sizes.svg": GOOD_SVG, "label-v2.png": await png(), "still.webp": await sharp(await png()).webp().toBuffer() });
  try {
    const { errors, list } = await checkFigures(dir, { write: true });
    assert.deepEqual(errors, []);
    assert.deepEqual(list.map((e) => [e.file, e.width, e.height]), [["cask-sizes.svg", 340, 180], ["label-v2.png", 40, 20], ["still.webp", 40, 20]]);
    assert.match(list[0].sha256, /^[0-9a-f]{64}$/);
    assert.deepEqual((await checkFigures(dir)).errors, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("F-1 위반 묶음은 각자 그 항목 번호로 실패한다", async () => {
  const jpeg = await sharp(await png()).jpeg().toBuffer();
  const exifPng = await sharp(await png()).withExif({ IFD0: { Copyright: "x" } }).png().toBuffer();
  const cases = {
    "Bad_Name.svg": [GOOD_SVG, 1], "photo.jpg": [jpeg, 1],
    "fake.png": [jpeg, 2], "notsvg.svg": [await png(), 2], "rootless.svg": ["<html><svg/></html>", 2],
    "huge.svg": [svg(`<desc>${"x".repeat(201 * 1024)}</desc>`), 3],
    "wide.png": [await png(1700, 10), 4], "noviewbox.svg": [svg("", 'width="10" height="10"'), 4],
    "script.svg": [svg("<script>alert(1)</script>"), 5], "onload.svg": [svg("", 'viewBox="0 0 10 10" onload="alert(1)"'), 5],
    "fo.svg": [svg("<foreignObject/>"), 5], "ext-href.svg": [svg('<image href="https://evil.example/x.png"/>'), 5],
    "xlink.svg": [svg('<a xlink:href="javascript:alert(1)">x</a>'), 5], "doctype.svg": ['<!DOCTYPE svg [<!ENTITY x "y">]>' + svg(""), 5],
    "import.svg": [svg("<style>@import 'https://evil.example/a.css';</style>"), 5], "ext-url.svg": [svg('<rect fill="url(https://evil.example/p)"/>'), 5],
    "anim.svg": [svg('<a><set attributeName="href" to="javascript:alert(1)"/></a>'), 5],
    "exif.png": [exifPng, 6],
  };
  for (const [name, [body, item]] of Object.entries(cases)) {
    assert.deepEqual(await errorsOf({ [name]: body }), [`${item}:${name}`], name);
  }
});

test("F-1 목록이 어긋나거나(7) 같은 이름을 덮어쓰면(8) 실패한다", async () => {
  const dir = folder({ "cask-sizes.svg": GOOD_SVG });
  try {
    assert.deepEqual((await checkFigures(dir)).errors.map((e) => e.item), [7]);       // 목록 없음
    const { list } = await checkFigures(dir, { write: true });
    writeFileSync(join(dir, "extra.svg"), GOOD_SVG);
    assert.deepEqual((await checkFigures(dir)).errors.map((e) => e.item), [7]);       // 목록 누락
    await checkFigures(dir, { write: true });
    writeFileSync(join(dir, "cask-sizes.svg"), GOOD_SVG.replace("340", "341"));
    await checkFigures(dir, { write: true });
    const errors = (await checkFigures(dir, { against: "origin/dev", readRef: () => list })).errors;
    assert.deepEqual(errors.map((e) => `${e.item}:${e.file}`), ["8:cask-sizes.svg"]);
    assert.deepEqual((await checkFigures(dir, { against: "origin/dev", readRef: () => null })).errors, []); // dev에 목록이 아직 없음
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("F-2 폰 사진은 회전·메타데이터 제거·축소된 WebP가 되고, HEIC는 멈춘다", async () => {
  const src = folder({});
  const dir = folder({});
  try {
    const noisy = await sharp({ create: { width: 2400, height: 1600, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 60 } } })
      .withMetadata({ orientation: 6 })
      .withExif({ IFD0: { Make: "TestPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 33/1 0/1" } })
      .jpeg({ quality: 95 }).toBuffer();
    const before = await sharp(noisy).metadata();
    assert.ok(before.exif && before.orientation === 6, "시험 원본에 EXIF·방향이 있어야 함");
    writeFileSync(join(src, "Distillery Photo.JPG"), noisy);
    const file = await addFigure(join(src, "Distillery Photo.JPG"), { dir });
    assert.equal(file, "distillery-photo.webp");
    const { errors, list } = await checkFigures(dir, { write: true });
    assert.deepEqual(errors, []);
    const after = await sharp(readFileSync(join(dir, file))).metadata();
    assert.equal(after.format, "webp");
    assert.equal(after.exif, undefined); assert.equal(after.xmp, undefined);
    assert.ok(after.height > after.width && after.height <= 1600, `${after.width}x${after.height}`); // 방향 6 → 세로, 긴 변 ≤1600 (잡음 사진이라 1280 단계까지 감)
    assert.ok(list[0].bytes <= 500 * 1024, `${list[0].bytes} bytes`);
    await assert.rejects(addFigure(join(src, "Distillery Photo.JPG"), { dir }), /이미 있어요/);
    await assert.rejects(addFigure(join(src, "IMG_0001.HEIC"), { dir }), { message: HEIC_MESSAGE });
  } finally { rmSync(src, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); }
});
