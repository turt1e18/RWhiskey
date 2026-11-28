// 브라우저에서만 쓴다: 고른 사진을 긴 변 1600px JPEG로 다시 그린다.
// 다시 그리면 촬영 위치(EXIF GPS) 같은 메타데이터가 사라지고, 휴대폰 사진의 회전도 바로잡힌다. 서버도 한 번 더 검사한다.
import { FULL_EDGE, fitSize } from "./notePhoto";

export class PhotoDecodeError extends Error { constructor() { super("PHOTO_DECODE"); this.name = "PhotoDecodeError"; } }

export async function toUploadJpeg(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  // HEIC처럼 브라우저가 못 여는 형식은 여기서 실패한다.
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { throw new PhotoDecodeError(); }
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height, FULL_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoDecodeError();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new PhotoDecodeError();
    return blob;
  } finally {
    bitmap.close();
  }
}
