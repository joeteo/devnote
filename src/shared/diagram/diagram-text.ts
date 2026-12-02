/**
 * 다이어그램 코드에서 사람이 쓴 글자만 남긴다(설계서 6.2절). 검색 색인이 쓴다.
 * 도형·화살표·메시지 글자는 남기고 Mermaid 문법 낱말·화살표·색 값은 뺀다.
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

export function diagramSearchText(source: string): string {
  return source
    .split("\n")
    .map((line) => wordsOf(line).join(" "))
    .filter((line) => line !== "")
    .join("\n");
}
