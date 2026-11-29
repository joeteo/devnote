/**
 * 내보낼 이미지. composite.png(편집 결과)를 읽어 필요하면 줄이고 data URL 로 만든다.
 * 줄이고 바꾸는 일(EncodeImage)은 Electron 의 nativeImage 가 한다. 시험에서는 그대로 돌려주는 것을 넘긴다.
 */

export interface EncodedImage {
  readonly mime: "image/png" | "image/jpeg";
  readonly bytes: Uint8Array;
}

/** maxWidth 가 null 이면 원본 그대로 */
export type EncodeImage = (png: Uint8Array, maxWidth: number | null) => EncodedImage;

export type ReadImage = (imageId: string) => Promise<Uint8Array | null>;

/** 이미지 ID → data URL. 찾지 못한 것은 null */
export async function imageDataUrls(
  imageIds: readonly string[],
  read: ReadImage,
  encode: EncodeImage,
  maxWidth: number | null,
): Promise<ReadonlyMap<string, string | null>> {
  const unique = [...new Set(imageIds)];
  const entries = await Promise.all(
    unique.map(async (imageId) => {
      const png = await read(imageId);
      if (png === null) return [imageId, null] as const;
      const encoded = encode(png, maxWidth);
      return [imageId, `data:${encoded.mime};base64,${Buffer.from(encoded.bytes).toString("base64")}`] as const;
    }),
  );
  return new Map(entries);
}
