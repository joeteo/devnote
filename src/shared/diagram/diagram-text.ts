import { diagramEngineOf } from "./diagram-engine.js";
import { readWaveJson } from "./wavedrom-render.js";

/**
 * 다이어그램 코드에서 사람이 쓴 글자만 남긴다(설계서 6.2절). 검색 색인이 쓴다.
 * 도형·화살표·메시지 글자는 남기고 Mermaid 문법 낱말·화살표·색 값은 뺀다. WaveDrom 은 파형 기호(wave) 밖의 글자 값을 남긴다.
 */

const SYNTAX_WORDS = new Set([
  "flowchart", "graph", "statediagram", "statediagram-v2", "sequencediagram", "packet", "packet-beta", "block", "block-beta",
  "td", "tb", "bt", "lr", "rl", "subgraph", "end", "direction", "classdef", "class", "style", "linkstyle", "click",
  "state", "as", "note", "left", "right", "of", "over", "participant", "actor", "alt", "else", "opt", "loop", "par", "and",
  "critical", "break", "rect", "activate", "deactivate", "autonumber", "title", "columns", "space", "fill", "stroke",
  "color", "none", "entry", "exit",
]);

/** 한 줄에서 글자 토막: 따옴표·괄호 안 글, 콜론 뒤 글, 그 밖의 낱말 */
function wordsOf(line: string): string[] {
  const cleaned = line
    .replace(/%%.*$/, "")
    .replace(/#[0-9a-fA-F]{3,8}\b/g, " ")
    .replace(/[-=.ox<>|]{2,}[>xo)]?/g, " ")
    .replace(/[[\](){}"|:;,@*]/g, " ");
  return cleaned.split(/\s+/).filter((word) => word !== "" && !SYNTAX_WORDS.has(word.toLowerCase()) && !/^\d+(-\d+)?$/.test(word));
}

/** WaveJSON 의 글자 값(신호·필드 이름, 데이터 칸, 속성). 파형 기호와 설정은 뺀다 */
function waveJsonWords(value: unknown, key: string, words: string[]): void {
  if (key === "wave" || key === "config") return;
  if (typeof value === "string") words.push(value);
  else if (Array.isArray(value)) for (const item of value) waveJsonWords(item, key, words);
  else if (typeof value === "object" && value !== null) for (const [child, item] of Object.entries(value)) waveJsonWords(item, child, words);
}

export function diagramSearchText(source: string): string {
  if (diagramEngineOf(source) === "wavedrom") {
    const read = readWaveJson(source);
    const words: string[] = [];
    if (read.ok) waveJsonWords(read.value, "", words);
    return words.filter((word) => word.trim() !== "").join("\n");
  }
  return source
    .split("\n")
    .map((line) => wordsOf(line).join(" "))
    .filter((line) => line !== "")
    .join("\n");
}
