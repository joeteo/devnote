/**
 * 붙여넣거나 놓은 이미지 파일을 PNG 바이트로. 저장소는 PNG 만 받는다(original.png).
 * PNG 는 손대지 않고, JPEG·WebP·GIF 는 첫 장면을 PNG 로 다시 그린다.
 */

const PNG_TYPE = "image/png";

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

export async function toPngBytes(file: Blob): Promise<Uint8Array> {
  if (file.type === PNG_TYPE) return new Uint8Array(await file.arrayBuffer());
  const bitmap = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const png = await canvas.convertToBlob({ type: PNG_TYPE });
  return new Uint8Array(await png.arrayBuffer());
}
