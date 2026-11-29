import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import subsetFont from "subset-font";

/**
 * 내보낸 HTML 에 넣는 글꼴. 실제로 쓴 글자만 남겨 woff2 로 내장한다(설계서 9.2절).
 * 번들 글꼴(Pretendard·D2Coding·Noto Serif KR)만 넣는다. 이 PC 에 설치된 글꼴은 이름만 앞에 둔다.
 */

const require = createRequire(import.meta.url);

/** 패키지 안 파일의 절대 경로 */
function packageFile(specifier: string): string {
  return require.resolve(specifier);
}

/** 어느 글자가 와도 같은 모양이 나오게 늘 넣는 글자(숫자·문장부호) */
const ALWAYS = " 0123456789.,:;!?'\"()[]{}<>-_=+*/\\|@#$%^&~`";

interface FontFace {
  readonly family: string;
  readonly weight: string;
  readonly style: string;
  readonly file: string;
  /** 없으면 모든 글자 */
  readonly ranges: readonly (readonly [number, number])[] | null;
  readonly rangeText: string | null;
}

function dataUrl(bytes: Uint8Array): string {
  return `data:font/woff2;base64,${Buffer.from(bytes).toString("base64")}`;
}

function faceCss(face: FontFace, source: string, display = "swap"): string {
  const range = face.rangeText === null ? "" : `unicode-range:${face.rangeText};`;
  return `@font-face{font-family:"${face.family}";font-style:${face.style};font-weight:${face.weight};font-display:${display};src:url(${source}) format("woff2");${range}}`;
}

function parseRanges(text: string): (readonly [number, number])[] {
  return text.split(",").map((part) => {
    const [start, end] = part.trim().replace(/^U\+/i, "").split("-");
    const from = Number.parseInt(start ?? "0", 16);
    return [from, end === undefined ? from : Number.parseInt(end, 16)] as const;
  });
}

/** 글꼴 CSS 의 @font-face 들. woff2 만 쓴다 */
export function parseFontFaces(css: string, cssFile: string): FontFace[] {
  const faces: FontFace[] = [];
  for (const match of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = match[1] ?? "";
    const read = (name: string): string | undefined => new RegExp(`${name}\\s*:\\s*([^;]+)`).exec(body)?.[1]?.trim();
    const url = /url\(([^)]+\.woff2)\)/.exec(body)?.[1]?.replace(/["']/g, "");
    if (url === undefined) continue;
    const rangeText = read("unicode-range") ?? null;
    faces.push({
      family: (read("font-family") ?? "").replace(/["']/g, ""),
      weight: read("font-weight") ?? "400",
      style: read("font-style") ?? "normal",
      file: join(dirname(cssFile), url),
      ranges: rangeText === null ? null : parseRanges(rangeText),
      rangeText,
    });
  }
  return faces;
}

function charactersIn(text: string, ranges: FontFace["ranges"]): string {
  const unique = [...new Set(text)];
  if (ranges === null) return unique.join("");
  return unique.filter((character) => ranges.some(([from, to]) => (character.codePointAt(0) ?? 0) >= from && (character.codePointAt(0) ?? 0) <= to)).join("");
}

const fileCache = new Map<string, Promise<Buffer>>();

function readFont(file: string): Promise<Buffer> {
  let pending = fileCache.get(file);
  if (pending === undefined) {
    pending = readFile(file);
    fileCache.set(file, pending);
  }
  return pending;
}

async function subsetFaces(faces: readonly FontFace[], text: string, display?: string): Promise<string[]> {
  const rules = await Promise.all(
    faces.map(async (face) => {
      const characters = charactersIn(text, face.ranges);
      if (characters === "") return null;
      const bytes = await subsetFont(await readFont(face.file), characters, { targetFormat: "woff2" });
      return faceCss(face, dataUrl(bytes), display);
    }),
  );
  return rules.filter((rule): rule is string => rule !== null);
}

/** 문서가 쓰는 굵기: 본문 400, 표 머리글·목차 600, 제목 2·3 650, 제목 1·굵게 700 */
const PRINT_WEIGHTS = [400, 600, 650, 700] as const;

/**
 * 본문 글꼴 Pretendard. 화면용은 가변 글꼴 하나(쓰는 굵기 400~700 만 남긴다).
 * PDF 는 가변 축을 담지 못해 기본 굵기로 찍히므로 굵기마다 고정한 글꼴을 따로 넣는다
 */
async function pretendard(text: string, staticWeights: boolean): Promise<string> {
  const file = packageFile("pretendard/dist/web/variable/woff2/PretendardVariable.woff2");
  const characters = [...new Set(text + ALWAYS)].join("");
  const face = (weight: string): FontFace => ({ family: "Pretendard Variable", weight, style: "normal", file, ranges: null, rangeText: null });
  if (!staticWeights) {
    const bytes = await subsetFont(await readFont(file), characters, { targetFormat: "woff2", variationAxes: { wght: { min: 400, max: 700 } } });
    return faceCss(face("400 700"), dataUrl(bytes));
  }
  const rules: string[] = [];
  for (const weight of PRINT_WEIGHTS) {
    const bytes = await subsetFont(await readFont(file), characters, { targetFormat: "woff2", variationAxes: { wght: weight } });
    rules.push(faceCss(face(String(weight)), dataUrl(bytes)));
  }
  return rules.join("\n");
}

async function d2coding(text: string): Promise<string> {
  const file = packageFile("d2coding/fonts/d2coding-full.woff2");
  const bytes = await subsetFont(await readFont(file), [...new Set(text + ALWAYS)].join(""), { targetFormat: "woff2" });
  return faceCss({ family: "D2Coding", weight: "400", style: "normal", file, ranges: null, rangeText: null }, dataUrl(bytes));
}

/** Noto Serif KR 은 글자 범위로 나뉜 파일들이다. 쓴 글자가 든 파일만 줄여 넣는다 */
async function notoSerif(text: string): Promise<string[]> {
  const faces = await Promise.all(
    ["400", "700"].map(async (weight) => {
      const cssFile = packageFile(`@fontsource/noto-serif-kr/${weight}.css`);
      return parseFontFaces(await readFile(cssFile, "utf8"), cssFile);
    }),
  );
  return subsetFaces(faces.flat(), text + ALWAYS);
}

export const BUNDLED_SERIF = "Noto Serif KR";

export interface FontRequest {
  /** 화면에 보이는 모든 글자 */
  readonly text: string;
  /** 코드 글꼴로 보이는 글자 */
  readonly codeText: string;
  /** 본문 글꼴 설정. null 이면 Pretendard */
  readonly bodyFont: string | null;
  /** PDF 로 찍는다. 가변 글꼴 대신 굵기마다 고정한 글꼴을 넣는다 */
  readonly forPrint: boolean;
}

/** @font-face 들(CSS 글자) */
export async function embeddedFontCss(request: FontRequest): Promise<string> {
  const rules = await Promise.all([
    pretendard(request.text, request.forPrint),
    request.codeText === "" ? Promise.resolve("") : d2coding(request.codeText),
    request.bodyFont === BUNDLED_SERIF ? notoSerif(request.text).then((faces) => faces.join("\n")) : Promise.resolve(""),
  ]);
  return rules.filter((rule) => rule !== "").join("\n");
}

/** KaTeX CSS 를 글꼴까지 넣은 하나로. 수식에 쓴 글자만 남긴다 */
export async function embeddedKatexCss(mathText: string): Promise<string> {
  const cssFile = packageFile("katex/dist/katex.min.css");
  const css = await readFile(cssFile, "utf8");
  const faces = parseFontFaces(css, cssFile);
  // 기호 글꼴은 글자가 겹친다. 어느 글꼴이 그 글자를 그릴지는 KaTeX 클래스가 정하므로 모든 글꼴을 같은 글자로 줄인다
  const rules = await subsetFaces(faces, mathText + ALWAYS, "block");
  return css.replace(/@font-face\s*\{[^}]*\}/g, "") + "\n" + rules.join("\n");
}
