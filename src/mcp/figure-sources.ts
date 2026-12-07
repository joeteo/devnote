import { readFile, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import type { AppJobs } from "./app-jobs.js";
import { ToolError } from "./protocol.js";
import type { OpenedVault } from "./vault-access.js";

/**
 * 본문의 그림 파일 경로(figure[data-src])를 Vault 그림으로 바꾼다(설계서 11.4절).
 * AI 는 그림을 따로 가져오지 않고 본문에 경로를 써서 한 번에 저장한다. 저장 관문은 data-img 만 받으므로 저장 전에 바꾼다.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 그림 파일 크기 한도. 캡처 한 장은 보통 수 MB 다 */
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const FIGURE_OPEN = /<figure\b([^>]*)>(\s*<img\b[^>]*>)?/g;
const SOURCE_ATTRIBUTE = /\s*\bdata-src\s*=\s*"([^"]*)"/;

interface PlacedImage {
  readonly imageId: string;
  readonly width: number;
  readonly height: number;
}

function decodeAttribute(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** 본문에 쓴 그림 파일 경로들(처음 나온 순서, 겹치지 않게) */
export function figureSourcesOf(body: string): string[] {
  const paths: string[] = [];
  for (const match of body.matchAll(FIGURE_OPEN)) {
    const source = SOURCE_ATTRIBUTE.exec(match[1] ?? "");
    if (source === null) continue;
    const path = decodeAttribute(source[1] ?? "");
    if (!paths.includes(path)) paths.push(path);
  }
  return paths;
}

/** data-src 그림을 data-img 그림으로 바꾼다. 경로 뒤에 있던 img 는 앱이 쓰는 img 로 바꾼다 */
export function withPlacedImages(body: string, placed: ReadonlyMap<string, PlacedImage>): string {
  return body.replace(FIGURE_OPEN, (whole, attributes: string) => {
    const source = SOURCE_ATTRIBUTE.exec(attributes);
    if (source === null) return whole;
    const image = placed.get(decodeAttribute(source[1] ?? ""));
    if (image === undefined) return whole;
    return `<figure data-img="${image.imageId}"${attributes.replace(SOURCE_ATTRIBUTE, "")}><img src="" width="${image.width}" height="${image.height}">`;
  });
}

async function checkedFile(path: string): Promise<void> {
  if (!isAbsolute(path)) throw new ToolError(`Image paths in data-src must be absolute: ${path}`);
  const info = await stat(path).catch(() => null);
  if (info === null || !info.isFile()) throw new ToolError(`Image file not found: ${path}`);
  if (info.size > MAX_IMAGE_BYTES) throw new ToolError(`The image is too large (over 50 MB): ${path}`);
}

/**
 * 본문의 그림 파일을 Vault 에 넣고 data-img 본문을 돌려준다. 경로가 없으면 본문 그대로다.
 * 파일과 형식(check)을 먼저 본 뒤에 넣어, 틀린 본문 때문에 쓰지 않는 그림이 남지 않게 한다
 */
export async function placeFigureSources(vault: OpenedVault, jobs: AppJobs, body: string, check: (placeholderBody: string) => Promise<void> | void): Promise<string> {
  const paths = figureSourcesOf(body);
  if (paths.length === 0) return body;
  for (const path of paths) await checkedFile(path);
  const placeholders = new Map(paths.map((path, index) => [path, { imageId: `img_${index.toString(16).padStart(12, "0")}`, width: 1, height: 1 }]));
  await check(withPlacedImages(body, placeholders));
  const placed = new Map<string, PlacedImage>();
  for (const path of paths) {
    const bytes = await readFile(path);
    const isPng = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
    const png = isPng ? bytes : await jobs.convertImage(path);
    const imported = await vault.session.importImage(png, "ai");
    placed.set(path, { imageId: imported.imageId, width: imported.width, height: imported.height });
  }
  return withPlacedImages(body, placed);
}
