import { readWaveJson } from "@shared/diagram/wavedrom-render.js";
import { listObjectSpans, type TextSpan } from "./wavejson-spans.js";

/**
 * 타이밍 그림에서 고치는 글자: 신호 이름(name)과 데이터 칸 글자(data 목록의 한 항목).
 * 코드에서 그 글자만 바꿔 쓴다(주석·모양을 지킨다). 묶음이 있어 그림 줄과 signal 차례가 맞지 않으면 고치지 않는다.
 */

export interface TimingText {
  readonly kind: "name" | "data";
  /** signal 목록 차례(= 그림 줄) */
  readonly lane: number;
  /** data 목록 차례. name 이면 0 */
  readonly index: number;
}

/** 그림 줄과 signal 항목이 하나씩 맞으면 항목마다 글 자리. 아니면 null */
function signalSpans(source: string): readonly TextSpan[] | null {
  const read = readWaveJson(source);
  if (!read.ok || read.kind !== "timing") return null;
  const signals = read.value["signal"] as unknown[];
  if (!signals.every((signal) => typeof signal === "object" && signal !== null && !Array.isArray(signal))) return null;
  const spans = listObjectSpans(source, "signal");
  return spans?.length === signals.length ? spans : null;
}

/** 글을 같은 따옴표로 감싼 JSON5 글자 */
function quoted(text: string, quote: string): string {
  return `${quote}${text.replace(/\\/g, "\\\\").replace(new RegExp(quote, "g"), `\\${quote}`)}${quote}`;
}

/** item 안 key 의 글자 값 자리(따옴표 포함, item 기준) */
function stringValueAt(item: string, key: string): { readonly start: number; readonly end: number; readonly quote: string } | null {
  const match = new RegExp(`(["']?\\b${key}["']?\\s*:\\s*)(["'\`])((?:\\\\.|(?!\\2)[^\\\\])*)\\2`).exec(item);
  if (match === null) return null;
  const start = match.index + match[1]!.length;
  return { start, end: match.index + match[0].length, quote: match[2]! };
}

/** data 목록의 index 번째 글자 자리(따옴표 포함, item 기준). 목록이 아니면 null */
function dataItemAt(item: string, index: number): { readonly start: number; readonly end: number; readonly quote: string } | null {
  const open = /["']?\bdata["']?\s*:\s*\[/.exec(item);
  if (open === null) return null;
  let count = 0;
  for (let at = open.index + open[0].length; at < item.length; at += 1) {
    const char = item[at]!;
    if (char === "]") return null;
    if (char !== "'" && char !== '"' && char !== "`") continue;
    const start = at;
    for (at += 1; at < item.length && item[at] !== char; at += 1) if (item[at] === "\\") at += 1;
    if (count === index) return { start, end: at + 1, quote: char };
    count += 1;
  }
  return null;
}

/** 글자를 바꾼 코드. 고칠 수 없는 자리면 null */
export function withTimingText(source: string, target: TimingText, text: string): string | null {
  const span = signalSpans(source)?.[target.lane];
  if (span === undefined) return null;
  const item = source.slice(span.start, span.end);
  if (target.kind === "data") {
    const at = dataItemAt(item, target.index);
    return at === null ? null : `${source.slice(0, span.start + at.start)}${quoted(text, at.quote)}${source.slice(span.start + at.end)}`;
  }
  const at = stringValueAt(item, "name");
  if (at !== null) return `${source.slice(0, span.start + at.start)}${quoted(text, at.quote)}${source.slice(span.start + at.end)}`;
  // 이름이 없던 신호는 맨 앞에 넣는다
  return `${source.slice(0, span.start + 1)}name: ${quoted(text, "'")}, ${source.slice(span.start + 1)}`;
}
