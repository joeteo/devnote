/** WaveJSON 코드 안 글 자리 찾기. 그림에서 고친 것을 코드의 그 자리만 바꿔 쓰는 데 쓴다(주석·모양을 지킨다) */

export interface TextSpan {
  readonly start: number;
  readonly end: number;
}

/** key 목록(예: reg, signal)의 맨 바깥 객체마다 글 자리(start 포함, end 제외). 글 안의 괄호·주석은 건너뛴다. 목록이 없으면 null */
export function listObjectSpans(source: string, key: string): TextSpan[] | null {
  const open = new RegExp(`["']?\\b${key}["']?\\s*:\\s*\\[`).exec(source);
  if (open === null) return null;
  const spans: TextSpan[] = [];
  let depth = 0;
  let start = -1;
  for (let at = open.index + open[0].length; at < source.length; at += 1) {
    const char = source[at]!;
    if (char === "'" || char === '"' || char === "`") {
      for (at += 1; at < source.length && source[at] !== char; at += 1) if (source[at] === "\\") at += 1;
    } else if (char === "/" && source[at + 1] === "/") {
      while (at < source.length && source[at] !== "\n") at += 1;
    } else if (char === "/" && source[at + 1] === "*") {
      const close = source.indexOf("*/", at + 2);
      at = close < 0 ? source.length : close + 1;
    } else if (char === "{" || char === "[") {
      if (depth === 0 && char === "{") start = at;
      depth += 1;
    } else if (char === "}" || char === "]") {
      if (depth === 0) break;
      depth -= 1;
      if (depth === 0 && char === "}" && start >= 0) {
        spans.push({ start, end: at + 1 });
        start = -1;
      }
    }
  }
  return spans;
}
