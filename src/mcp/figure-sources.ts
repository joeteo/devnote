import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { pngSize, whitePng } from "@main/vault/index.js";
import { CANVAS_MAX, emptyScene } from "@shared/scene/index.js";
import { MarkProblems, NO_EDITS, readCrop, readMarks, type MarkEdits } from "@shared/scene/marks.js";
import type { AppJobs, DrawnMarks } from "./app-jobs.js";
import { pictureFileProblems } from "./picture-files.js";
import { ToolError } from "./protocol.js";
import type { OpenedVault } from "./vault-access.js";
import { imageFileOf } from "./tools/read-tools.js";

/**
 * 본문의 그림 파일 경로(figure[data-src])를 Vault 그림으로 바꾼다(설계서 11.4절).
 * AI 는 그림을 따로 가져오지 않고 본문에 경로를 써서 한 번에 저장한다. 저장 관문은 data-img 만 받으므로 저장 전에 바꾼다.
 * data-marks(표시 목록 JSON)·data-crop(자르기)을 함께 주면 원본은 그대로 두고 표시를 scene.json 에 남긴다 — 앱 이미지 편집기에서 이어서 고친다.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 그림 파일 크기 한도. 캡처 한 장은 보통 수 MB 다 */
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
/** figure 여는 태그. 속성값 안의 > (표시 글자) 에서 끊기지 않게 따옴표를 건너뛴다 */
const FIGURE_OPEN = /<figure\b((?:[^>"']|"[^"]*"|'[^']*')*)>(\s*<img\b[^>]*>)?/g;

interface PlacedImage {
  readonly imageId: string;
  readonly width: number;
  readonly height: number;
}

/** 본문에 쓴 그림 하나. 같은 파일·표시·자르기면 같은 그림이다. 빈 캔버스(data-canvas)는 path 대신 canvas */
export interface FigureSource {
  readonly key: string;
  readonly path: string;
  readonly canvas: { readonly w: number; readonly h: number } | null;
  /** data-marks 값(JSON 글). 없으면 null */
  readonly marks: string | null;
  /** data-crop 값. 없으면 null */
  readonly crop: string | null;
}

/** 넣은 그림. 결과에 적어 AI 가 합성 그림을 열어 보고 ID 로 고치게 한다 */
export interface PlacedFigure extends PlacedImage {
  readonly source: string;
  readonly marked: boolean;
  /** 노트에 보이는 그림 파일 */
  readonly file: string | null;
  readonly warnings: readonly string[];
}

function decodeAttribute(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function attributePattern(name: string): RegExp {
  return new RegExp(String.raw`\s*\b${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`);
}

const SOURCE_ATTRIBUTE = attributePattern("data-src");
const CANVAS_ATTRIBUTE = attributePattern("data-canvas");
const MARKS_ATTRIBUTE = attributePattern("data-marks");
const CROP_ATTRIBUTE = attributePattern("data-crop");

function attributeOf(attributes: string, pattern: RegExp): string | null {
  const match = pattern.exec(attributes);
  return match === null ? null : decodeAttribute(match[1] ?? match[2] ?? "");
}

/** "1600x900" → 크기. 틀리면 크기 0(검사에서 알린다) */
function canvasSizeOf(value: string): { w: number; h: number } {
  const match = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i.exec(value);
  return match === null ? { w: 0, h: 0 } : { w: Number(match[1]), h: Number(match[2]) };
}

function sourceOf(attributes: string): FigureSource | null {
  const path = attributeOf(attributes, SOURCE_ATTRIBUTE);
  const canvasValue = path === null ? attributeOf(attributes, CANVAS_ATTRIBUTE) : null;
  if (path === null && canvasValue === null) return null;
  const marks = attributeOf(attributes, MARKS_ATTRIBUTE);
  const crop = attributeOf(attributes, CROP_ATTRIBUTE);
  const canvas = canvasValue === null ? null : canvasSizeOf(canvasValue);
  const where = path ?? `canvas:${canvasValue ?? ""}`;
  // 경로에는 줄바꿈이 없으니 줄바꿈으로 이어 열쇠를 만든다. 캔버스는 같은 글이어도 따로 만든다
  return { key: [where, marks ?? "", crop ?? ""].join("\n"), path: where, canvas, marks, crop };
}

/** 본문에 쓴 그림들(처음 나온 순서, 겹치지 않게) */
export function figureSourcesOf(body: string): FigureSource[] {
  const sources: FigureSource[] = [];
  for (const match of body.matchAll(FIGURE_OPEN)) {
    const source = sourceOf(match[1] ?? "");
    if (source !== null && !sources.some((known) => known.key === source.key)) sources.push(source);
  }
  return sources;
}

/** data-src 그림을 data-img 그림으로 바꾼다. 경로 뒤에 있던 img 는 앱이 쓰는 img 로 바꾼다. placed 의 열쇠는 FigureSource.key */
export function withPlacedImages(body: string, placed: ReadonlyMap<string, PlacedImage>): string {
  return body.replace(FIGURE_OPEN, (whole, attributes: string) => {
    const source = sourceOf(attributes);
    if (source === null) return whole;
    const image = placed.get(source.key);
    if (image === undefined) return whole;
    const rest = attributes.replace(SOURCE_ATTRIBUTE, "").replace(CANVAS_ATTRIBUTE, "").replace(MARKS_ATTRIBUTE, "").replace(CROP_ATTRIBUTE, "");
    return `<figure data-img="${image.imageId}"${rest}><img src="" width="${image.width}" height="${image.height}">`;
  });
}

async function checkedSource(source: FigureSource): Promise<void> {
  if (source.canvas === null) return checkedFile(source.path);
  const { w, h } = source.canvas;
  if (w < 16 || h < 16 || w > CANVAS_MAX || h > CANVAS_MAX) throw new ToolError(`data-canvas must be "<width>x<height>" in pixels, each 16-${CANVAS_MAX}: ${source.path.slice("canvas:".length)}`);
}

async function checkedFile(path: string): Promise<void> {
  if (!isAbsolute(path)) throw new ToolError(`Image paths in data-src must be absolute: ${path}`);
  const info = await stat(path).catch(() => null);
  if (info === null || !info.isFile()) throw new ToolError(`Image file not found: ${path}`);
  if (info.size > MAX_IMAGE_BYTES) throw new ToolError(`The image is too large (over 50 MB): ${path}`);
}

/** data-marks 의 picture 가 넣을 파일을 본다(edit_image_marks 와 같은 검사) */
async function checkPictureFiles(sources: readonly FigureSource[], edits: ReadonlyMap<string, MarkEdits>): Promise<void> {
  const problems: string[] = [];
  for (const [index, source] of sources.entries()) {
    const marked = edits.get(source.key);
    if (marked === undefined) continue;
    for (const problem of await pictureFileProblems(marked)) problems.push(`- figure ${index + 1} (${source.path}) data-marks: ${problem}`);
  }
  if (problems.length > 0) throw new ToolError(["Nothing was saved. Fix these picture files and send again:", ...problems].join("\n"));
}

/** 그림마다 표시 고치기. 표시도 자르기도 없는 그림은 빠진다 */
function editsOf(sources: readonly FigureSource[]): Map<string, MarkEdits> {
  const problems = new MarkProblems();
  const edits = new Map<string, MarkEdits>();
  sources.forEach((source, index) => {
    if (source.marks === null && source.crop === null && source.canvas === null) return;
    const name = `figure ${index + 1} (${source.path})`;
    let parsed: unknown = [];
    if (source.marks !== null) {
      try {
        parsed = JSON.parse(source.marks);
      } catch (cause) {
        problems.add(`${name} data-marks`, `isn't valid JSON (${cause instanceof Error ? cause.message : String(cause)}). Write it in single quotes, data-marks='[{"type":"rect",...}]', with ' in text written as &#39;`);
        return;
      }
    }
    const add = readMarks(parsed, `${name} data-marks`, problems);
    const crop = readCrop(source.crop ?? undefined, `${name} data-crop`, problems);
    edits.set(source.key, { ...NO_EDITS, add, crop });
  });
  if (problems.items.length > 0) throw new ToolError(["Nothing was saved. Some image marks are wrong:", ...problems.items.map((item) => `- ${item}`)].join("\n"));
  return edits;
}

/** 표시가 있는 그림을 앱을 한 번만 띄워 함께 그린다. 열쇠는 FigureSource.key */
async function drawAll(vault: OpenedVault, jobs: AppJobs, marked: readonly FigureSource[], pngs: ReadonlyMap<string, Uint8Array>, edits: ReadonlyMap<string, MarkEdits>, noteWidth: number): Promise<Map<string, DrawnMarks>> {
  const drawn = new Map<string, DrawnMarks>();
  if (marked.length === 0) return drawn;
  const folder = await mkdtemp(join(tmpdir(), "devnote-originals-"));
  try {
    const drawings = await Promise.all(
      marked.map(async (source, index) => {
        const png = pngs.get(source.path) as Uint8Array;
        const size = pngSize(png);
        if (size === null) throw new ToolError(`Couldn't read the image size: ${source.path}`);
        const original = join(folder, `${index}.png`);
        await writeFile(original, png);
        return { original, scene: emptyScene(size.width, size.height, source.canvas !== null), edits: edits.get(source.key) ?? NO_EDITS, noteWidth };
      }),
    );
    let outcomes: DrawnMarks[];
    try {
      outcomes = await jobs.drawMarks(vault.session.config.appearance.bodyFont, drawings);
    } catch (cause) {
      throw new ToolError(`Nothing was saved. Couldn't draw the image marks: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
    marked.forEach((source, index) => {
      const outcome = outcomes[index];
      if (outcome !== undefined) drawn.set(source.key, outcome);
    });
    return drawn;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * 본문의 그림 파일을 Vault 에 넣고 data-img 본문을 돌려준다. 경로가 없으면 본문 그대로다.
 * 파일·표시·형식(check)을 먼저 보고, 표시는 넣기 전에 그려 둔다. 그래서 틀린 본문이나 그리기 실패 때문에 쓰지 않는 그림이 남지 않는다
 */
export async function placeFigureSources(
  vault: OpenedVault,
  jobs: AppJobs,
  body: string,
  check: (placeholderBody: string) => Promise<void> | void,
  noteWidth: number,
): Promise<{ readonly body: string; readonly placed: readonly PlacedFigure[] }> {
  const sources = figureSourcesOf(body);
  if (sources.length === 0) return { body, placed: [] };
  for (const source of sources) await checkedSource(source);
  const edits = editsOf(sources);
  await checkPictureFiles(sources, edits);
  const placeholders = new Map(sources.map((source, index) => [source.key, { imageId: `img_${index.toString(16).padStart(12, "0")}`, width: 1, height: 1 }]));
  await check(withPlacedImages(body, placeholders));

  const pngs = new Map<string, Uint8Array>();
  const unreadable = new Set<string>();
  const problems: string[] = [];
  for (const source of sources) {
    if (pngs.has(source.path) || unreadable.has(source.path)) continue;
    if (source.canvas !== null) {
      pngs.set(source.path, whitePng(source.canvas.w, source.canvas.h));
      continue;
    }
    const bytes = await readFile(source.path);
    const isPng = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
    try {
      pngs.set(source.path, isPng ? bytes : await jobs.convertImage(source.path));
    } catch (cause) {
      problems.push(`- ${source.path}: ${cause instanceof Error ? cause.message : String(cause)}`);
      unreadable.add(source.path);
    }
  }
  if (problems.length > 0) throw new ToolError(["Nothing was saved. Couldn't read these image files; fix them and send again:", ...problems].join("\n"));
  const drawn = await drawAll(vault, jobs, sources.filter((source) => edits.has(source.key)), pngs, edits, noteWidth);

  const placed = new Map<string, PlacedImage>();
  const report: PlacedFigure[] = [];
  for (const source of sources) {
    const imported = await vault.session.importImage(pngs.get(source.path) as Uint8Array, "ai");
    const outcome = drawn.get(source.key);
    if (outcome !== undefined) await vault.session.saveImageEdit(imported.imageId, outcome.scene, outcome.png, outcome.pictures, { author: "ai" });
    const image = { imageId: imported.imageId, width: outcome?.width ?? imported.width, height: outcome?.height ?? imported.height };
    placed.set(source.key, image);
    report.push({ ...image, source: source.canvas === null ? source.path : `a blank ${source.canvas.w}×${source.canvas.h} canvas`, marked: outcome !== undefined, file: imageFileOf(vault, imported.imageId), warnings: outcome?.warnings ?? [] });
  }
  return { body: withPlacedImages(body, placed), placed: report };
}

/** 넣은 그림 줄(쓰기 도구 결과). 표시를 그린 그림은 합성 그림을 열어 보라고 적는다. 없으면 빈 글 */
export function placedFiguresLines(placed: readonly PlacedFigure[]): string {
  if (placed.length === 0) return "";
  const lines = placed.flatMap((image) => [
    `- ${image.imageId} (${image.width}×${image.height}) from ${image.source}${image.marked ? ` — marks drawn; open ${image.file ?? "(missing)"} to check their positions, fix with edit_image_marks` : ""}`,
    ...image.warnings.map((warning) => `  - check: ${warning}`),
  ]);
  return `\nImages:\n${lines.join("\n")}`;
}
