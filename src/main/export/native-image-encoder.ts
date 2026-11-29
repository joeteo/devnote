import { nativeImage } from "electron";
import type { EncodeImage } from "./export-images.js";

/** PNG 가 이보다 크면 JPEG 도 만들어 보고 확연히 작을 때만 쓴다. 캡처의 글자가 뭉개지지 않게 품질은 높게 둔다 */
const PNG_COMFORTABLE_BYTES = 300 * 1024;
const JPEG_QUALITY = 90;
const JPEG_WORTH_RATIO = 0.7;

/** 투명한 곳이 있으면 JPEG 로 바꾸지 않는다(검게 칠해진다) */
function isOpaque(image: Electron.NativeImage): boolean {
  const bitmap = image.toBitmap();
  for (let index = 3; index < bitmap.length; index += 4) if (bitmap[index] !== 255) return false;
  return true;
}

/** Electron 의 nativeImage 로 줄이고 바꾼다. 원본 크기면 PNG 를 그대로 둔다 */
export const encodeWithNativeImage: EncodeImage = (png, maxWidth) => {
  const image = nativeImage.createFromBuffer(Buffer.from(png));
  const { width } = image.getSize();
  if (maxWidth === null || image.isEmpty()) return { mime: "image/png", bytes: png };
  const sized = width > maxWidth ? image.resize({ width: maxWidth, quality: "best" }) : image;
  const asPng = width > maxWidth ? sized.toPNG() : Buffer.from(png);
  if (asPng.length <= PNG_COMFORTABLE_BYTES || !isOpaque(sized)) return { mime: "image/png", bytes: asPng };
  const asJpeg = sized.toJPEG(JPEG_QUALITY);
  return asJpeg.length < asPng.length * JPEG_WORTH_RATIO ? { mime: "image/jpeg", bytes: asJpeg } : { mime: "image/png", bytes: asPng };
};
