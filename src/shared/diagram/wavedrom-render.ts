import JSON5 from "json5";
import { onml, renderAny } from "wavedrom";
import waveSkins from "wavedrom/skins/default.js";
import { diagramText } from "./messages/index.js";

/**
 * WaveJSON(WaveDrom 코드) → SVG(설계서 9.5절). 화면 없이 그린다(노트 그림·편집 화면·내보내기·AI 쓰기 검사).
 * 코드는 JSON5 로만 읽는다. WaveDrom 의 자체 읽기는 코드를 자바스크립트로 실행하므로 쓰지 않는다.
 */

export type WaveDromKind = "timing" | "register";

export type WaveJsonRead = { readonly ok: true; readonly kind: WaveDromKind; readonly value: Record<string, unknown> } | { readonly ok: false; readonly error: string };

export type WaveDromRender = { readonly ok: true; readonly svg: string } | { readonly ok: false; readonly error: string };

export interface WaveDromOptions {
  /** SVG 안 id 앞머리. 한 화면에 그림이 여럿이어도 겹치지 않게 그림마다 다르게 준다 */
  readonly idPrefix: string;
  readonly fontFamily: string;
  /** 레지스터 필드마다 누를 자리(rect[data-field-index])를 덧그린다. 편집 화면만 쓴다 */
  readonly fieldHits?: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** 코드를 읽고 종류(signal → 타이밍, reg → 레지스터)를 가린다 */
export function readWaveJson(source: string): WaveJsonRead {
  let value: unknown;
  try {
    value = JSON5.parse(source);
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
  }
  const text = diagramText();
  if (!isObject(value)) return { ok: false, error: text.waveJsonNotObject };
  if (value["signal"] !== undefined) return Array.isArray(value["signal"]) ? { ok: true, kind: "timing", value } : { ok: false, error: text.waveJsonListExpected("signal") };
  if (value["reg"] !== undefined) {
    const fields = value["reg"];
    if (!Array.isArray(fields)) return { ok: false, error: text.waveJsonListExpected("reg") };
    const broken = fields.findIndex((field) => !isObject(field) || typeof field["bits"] !== "number" || !Number.isInteger(field["bits"]) || field["bits"] < 1);
    return broken < 0 ? { ok: true, kind: "register", value } : { ok: false, error: text.registerFieldBits(broken + 1) };
  }
  return { ok: false, error: text.waveJsonKindMissing };
}

/**
 * id·참조에 앞머리를 붙이고 <style> 규칙을 이 그림 안으로 가둔다(인라인 SVG 의 style 은 문서 전체에 걸린다).
 * 클래스 규칙은 클래스 이름에 앞머리를 붙여 가둔다. <use> 가 복제한 파형에는 #뿌리 아래 선택자가 걸리지 않는다
 */
function isolate(svg: string, prefix: string, fontFamily: string): string {
  const rootId = `${prefix}root`;
  const styled = new Set([...svg.matchAll(/\.([A-Za-z][\w-]*)\s*[{,]/g)].map((match) => match[1] ?? ""));
  const scopeSelector = (selector: string): string => (selector.startsWith(".") ? `.${prefix}${selector.slice(1)}` : `#${rootId} ${selector}`);
  const withIds = svg
    .replace(/\sid="([^"]+)"/g, (_match, id: string) => ` id="${prefix}${id}"`)
    .replace(/(xlink:href|href)="#([^"]+)"/g, (_match, attribute: string, id: string) => `${attribute}="#${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_match, id: string) => `url(#${prefix}${id})`)
    .replace(/\sclass="([^"]*)"/g, (_match, names: string) => ` class="${names.split(/\s+/).map((name) => (styled.has(name) ? `${prefix}${name}` : name)).join(" ")}"`);
  const tagEnd = withIds.indexOf(">");
  const rootTag = withIds.slice(0, tagEnd).replace(/\sid="[^"]*"/, "");
  const rest = withIds
    .slice(tagEnd)
    .replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (_match, open: string, css: string, close: string) => {
      const scoped = css
        .replace(/font-family:Helvetica/g, `font-family:${fontFamily}`)
        .replace(/(^|})([^{}]+)\{/g, (_rule, before: string, selectors: string) => `${before}${selectors.split(",").map((selector) => scopeSelector(selector.trim())).join(",")}{`);
      return `${open}${scoped}${close}`;
    });
  return `${rootTag} id="${rootId}"${rest}`;
}

/** 그린 폭(viewBox)을 width 로 적고 높이는 비율로 따라오게 한다(Mermaid 그림과 같다) */
function withDrawnSize(svg: string): string {
  const tagEnd = svg.indexOf(">");
  const tag = svg.slice(0, tagEnd);
  const width = /viewBox="[\d.\s-]*?\s([\d.]+)\s[\d.]+"/.exec(tag)?.[1];
  if (width === undefined) return svg;
  return `${tag.replace(/\s(?:width|height)="[^"]*"/g, "")} width="${width}"${svg.slice(tagEnd)}`;
}

interface PlacedField {
  readonly bits: number;
  readonly lsb: number;
  readonly msb: number;
}

interface RegisterLayout {
  readonly hspace: number;
  readonly vspace: number;
  readonly lanes: number;
  readonly mod: number;
  readonly margin: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
  readonly vflip?: boolean;
  readonly hflip?: boolean;
  readonly compact?: boolean;
  readonly legend?: unknown;
}

/** bit-field 가 그리며 적어 둔 자리(lsb·msb, 여백·한 줄 비트 수)로 필드마다 누를 칸을 만든다 */
function fieldHitRects(fields: readonly PlacedField[], layout: RegisterLayout): string {
  const { hspace, vspace, lanes, mod, margin } = layout;
  const width = hspace - margin.left - margin.right - 1;
  const height = vspace - margin.top - margin.bottom;
  const step = width / mod;
  const originY = layout.legend === undefined ? 0.5 : 12.5;
  const rects: string[] = [];
  fields.forEach((field, index) => {
    if (!(field.bits > 0)) return;
    for (let lane = Math.floor(field.lsb / mod); lane <= Math.floor(field.msb / mod); lane += 1) {
      const low = Math.floor(field.lsb / mod) === lane ? field.lsb % mod : 0;
      const high = Math.floor(field.msb / mod) === lane ? field.msb % mod : mod - 1;
      const row = layout.hflip === true ? lane : lanes - lane - 1;
      const y = originY + Math.round(row * (layout.compact === true ? height : vspace) + margin.top);
      const x = 0.5 + margin.left + step * (layout.vflip === true ? low : mod - high - 1);
      rects.push(`<rect data-field-index="${index}" x="${x}" y="${y}" width="${step * (high - low + 1)}" height="${height}" fill="transparent"/>`);
    }
  });
  return `<g class="register-field-hits">${rects.join("")}</g>`;
}

export function renderWaveDrom(source: string, options: WaveDromOptions): WaveDromRender {
  const read = readWaveJson(source);
  if (!read.ok) return read;
  const value = read.value;
  // bit-field 는 설정 객체에 그린 자리를 적어 둔다. 그 값을 읽으려고 새 객체를 넘긴다
  const config: Record<string, unknown> = { ...(isObject(value["config"]) ? value["config"] : {}) };
  if (read.kind === "register" && config["fontfamily"] === undefined) config["fontfamily"] = options.fontFamily;
  const drawn: Record<string, unknown> = { ...value, config };
  let svg: string;
  try {
    svg = onml.stringify(renderAny(0, drawn, waveSkins));
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
  }
  if (!svg.startsWith("<svg")) return { ok: false, error: diagramText().waveJsonKindMissing };
  if (options.fieldHits === true && read.kind === "register") {
    svg = svg.replace(/<\/svg>$/, `${fieldHitRects(drawn["reg"] as PlacedField[], config as unknown as RegisterLayout)}</svg>`);
  }
  return { ok: true, svg: withDrawnSize(isolate(svg, options.idPrefix, options.fontFamily)) };
}
