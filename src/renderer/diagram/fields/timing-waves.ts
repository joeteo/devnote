import { readWaveJson } from "@shared/diagram/wavedrom-render.js";
import { listObjectSpans } from "./wavejson-spans.js";

/**
 * 타이밍 그림에서 고칠 수 있는 신호: 묶음 없는 signal 목록의 0·1·x·z 로만 된 신호(클록·데이터·반 클록 엇갈림은 코드로).
 * 칸(클록 한 칸)을 0·1 로 바꾸면 그 신호의 wave 글만 코드에서 바꿔 쓴다.
 */

const PLAIN_WAVE = /^[01xz.]+$/;

/** 줄 번호(signal 목록 차례) → wave. 고칠 수 있는 신호만 */
export function editableWaves(source: string): ReadonlyMap<number, string> {
  const waves = new Map<number, string>();
  const read = readWaveJson(source);
  if (!read.ok || read.kind !== "timing") return waves;
  const signals = read.value["signal"] as unknown[];
  // 묶음(목록)이 있으면 줄 번호가 그림과 어긋나므로 고치지 않는다
  if (!signals.every((signal) => typeof signal === "object" && signal !== null && !Array.isArray(signal))) return waves;
  const spans = listObjectSpans(source, "signal");
  if (spans?.length !== signals.length) return waves;
  signals.forEach((signal, lane) => {
    const { wave, period, phase } = signal as Record<string, unknown>;
    if (typeof wave === "string" && PLAIN_WAVE.test(wave) && period === undefined && phase === undefined) waves.set(lane, wave);
  });
  return waves;
}

/** 칸마다 값. '.' 은 앞 칸 값(맨 앞이면 x) */
export function cycleValues(wave: string): string[] {
  const values: string[] = [];
  for (const char of wave) values.push(char === "." ? (values[values.length - 1] ?? "x") : char);
  return values;
}

/** from~to 칸(0부터)을 value 로 바꾼 wave. 이어지는 같은 값은 '.' 로 쓴다. 신호 길이를 넘는 칸은 두지 않는다 */
export function paintedWave(wave: string, from: number, to: number, value: "0" | "1"): string {
  const values = cycleValues(wave);
  for (let cycle = Math.max(0, Math.min(from, to)); cycle <= Math.min(Math.max(from, to), values.length - 1); cycle += 1) values[cycle] = value;
  return values.map((char, cycle) => (cycle > 0 && values[cycle - 1] === char ? "." : char)).join("");
}

/** lane 신호의 wave 글을 바꾼 코드. 찾지 못하면 null */
export function withWave(source: string, lane: number, wave: string): string | null {
  const span = listObjectSpans(source, "signal")?.[lane];
  if (span === undefined) return null;
  const item = source.slice(span.start, span.end);
  const match = /(["']?wave["']?\s*:\s*)(["'`])((?:\\.|(?!\2).)*)\2/.exec(item);
  if (match === null) return null;
  const at = span.start + match.index + match[1]!.length;
  return `${source.slice(0, at)}${match[2]}${wave}${match[2]}${source.slice(at + match[0].length - match[1]!.length)}`;
}
