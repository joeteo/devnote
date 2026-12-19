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
  readonly name?: unknown;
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

/** 레지스터를 그리는 한 줄 비트 수. 코드에 lanes 가 없으면 이 폭으로 줄을 나눈다 */
export const REGISTER_ROW_BITS = 8;

/**
 * bit-field 가 그리며 적어 둔 자리(lsb·msb, 여백·한 줄 비트 수)로 누를 칸을 만든다.
 * 필드마다 고른 표시를 그릴 테두리(register-field), 비트마다 누르고 끌 칸(register-bit). 칸은 아래 접근 글자 줄까지 덮는다
 */
function fieldHitRects(fields: readonly PlacedField[], layout: RegisterLayout): string {
  const { hspace, vspace, lanes, mod, margin } = layout;
  const width = hspace - margin.left - margin.right - 1;
  const height = vspace - margin.top - margin.bottom;
  const step = width / mod;
  const originY = layout.legend === undefined ? 0.5 : 12.5;
  const rowTop = (lane: number): number => originY + Math.round((layout.hflip === true ? lane : lanes - lane - 1) * (layout.compact === true ? height : vspace) + margin.top);
  const columnX = (low: number, high: number): number => 0.5 + margin.left + step * (layout.vflip === true ? low : mod - high - 1);
  const outlines: string[] = [];
  const bits: string[] = [];
  fields.forEach((field, index) => {
    if (!(field.bits > 0)) return;
    for (let lane = Math.floor(field.lsb / mod); lane <= Math.floor(field.msb / mod); lane += 1) {
      const low = Math.floor(field.lsb / mod) === lane ? field.lsb % mod : 0;
      const high = Math.floor(field.msb / mod) === lane ? field.msb % mod : mod - 1;
      outlines.push(`<rect class="register-field" data-field-index="${index}" x="${columnX(low, high)}" y="${rowTop(lane)}" width="${step * (high - low + 1)}" height="${height}" fill="transparent"/>`);
    }
    for (let bit = field.lsb; bit <= field.msb; bit += 1) {
      const column = bit % mod;
      bits.push(`<rect class="register-bit" data-field-index="${index}" data-bit="${bit}"${field.name === undefined ? " data-reserved" : ""} x="${columnX(column, column)}" y="${rowTop(Math.floor(bit / mod))}" width="${step}" height="${vspace - margin.top}" fill="transparent"/>`);
    }
  });
  return `<g class="register-field-hits">${outlines.join("")}${bits.join("")}</g>`;
}

export function renderWaveDrom(source: string, options: WaveDromOptions): WaveDromRender {
  const read = readWaveJson(source);
  if (!read.ok) return read;
  const value = read.value;
  // bit-field 는 설정 객체에 그린 자리를 적어 둔다. 그 값을 읽으려고 새 객체를 넘긴다
  const config: Record<string, unknown> = { ...(isObject(value["config"]) ? value["config"] : {}) };
  if (read.kind === "register" && config["fontfamily"] === undefined) config["fontfamily"] = options.fontFamily;
  if (read.kind === "register" && config["lanes"] === undefined) {
    // 한 줄에 8비트. 넘으면 위로 쌓는다(위 줄이 높은 비트). 줄에 모자란 맨 위 칸은 비워 그린다
    const total = (value["reg"] as { readonly bits?: unknown }[]).reduce((sum, field) => sum + (typeof field.bits === "number" ? field.bits : 0), 0);
    const declared = typeof config["bits"] === "number" ? config["bits"] : total;
    const lanes = Math.max(1, Math.ceil(declared / REGISTER_ROW_BITS));
    if (lanes > 1) {
      config["lanes"] = lanes;
      config["bits"] = lanes * REGISTER_ROW_BITS;
    }
  }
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
