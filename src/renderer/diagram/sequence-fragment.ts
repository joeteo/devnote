/**
 * 시퀀스 조각(loop·opt 등). 메시지 한 줄을 감싸고, 감싼 조각을 푼다. 조각은 한 겹만 둔다:
 * 조각 안 메시지에는 감싸기 대신 풀기를 보인다. Visimer 는 감싸기만 하고(제목이 영어) 풀기가 없어 앱이 코드를 고친다.
 */

export interface FragmentChoice {
  readonly kind: "loop" | "opt";
  /** 그림에 보이는 조각 제목 */
  readonly label: string;
}

export const FRAGMENT_CHOICES: readonly FragmentChoice[] = [
  { kind: "loop", label: "반복" },
  { kind: "opt", label: "조건" },
];

/** 조각 머리 줄 낱말. 가지(else·and)는 머리 줄과 같은 들여쓰기에 온다 */
const FRAGMENT_KEYWORDS = new Set(["loop", "alt", "opt", "par", "critical", "break", "rect"]);
const BRANCH_KEYWORDS = new Set(["else", "and", "option"]);

export interface Fragment {
  /** 머리 줄과 end 줄의 줄 번호(0부터) */
  readonly header: number;
  readonly end: number;
}

const indentOf = (line: string): number => line.length - line.trimStart().length;
const firstWord = (line: string): string => line.trim().split(/\s+/)[0] ?? "";

/** lineIndex 줄(메시지)을 바로 감싼 조각. 없으면 null */
export function enclosingFragment(code: string, lineIndex: number): Fragment | null {
  const lines = code.split("\n");
  const target = lines[lineIndex];
  if (target === undefined) return null;
  let indent = indentOf(target);
  for (let row = lineIndex - 1; row >= 0; row -= 1) {
    const line = lines[row] ?? "";
    if (line.trim() === "" || indentOf(line) >= indent) continue;
    const word = firstWord(line);
    if (BRANCH_KEYWORDS.has(word)) {
      indent = indentOf(line) + 1;
      continue;
    }
    if (!FRAGMENT_KEYWORDS.has(word)) return null;
    const headerIndent = indentOf(line);
    for (let next = lineIndex + 1; next < lines.length; next += 1) {
      const candidate = lines[next] ?? "";
      if (candidate.trim() === "end" && indentOf(candidate) === headerIndent) return { header: row, end: next };
    }
    return null;
  }
  return null;
}

/** lineIndex 줄을 조각 하나로 감싼다 */
export function wrapLine(code: string, lineIndex: number, choice: FragmentChoice): string {
  const lines = code.split("\n");
  const line = lines[lineIndex];
  if (line === undefined) return code;
  const indent = line.slice(0, indentOf(line));
  lines.splice(lineIndex, 1, `${indent}${choice.kind} ${choice.label}`, `${indent}  ${line.trim()}`, `${indent}end`);
  return lines.join("\n");
}

/** 조각을 푼다: 머리 줄·가지 줄·end 를 지우고 안쪽 줄을 머리 줄 들여쓰기로 맞춘다 */
export function unwrapFragment(code: string, fragment: Fragment): string {
  const lines = code.split("\n");
  const header = lines[fragment.header] ?? "";
  const headerIndent = indentOf(header);
  const inner = lines
    .slice(fragment.header + 1, fragment.end)
    .filter((line) => !(indentOf(line) === headerIndent && BRANCH_KEYWORDS.has(firstWord(line))))
    .map((line) => {
      const shift = Math.min(indentOf(line) - headerIndent, 2);
      return shift > 0 ? line.slice(shift) : line;
    });
  return [...lines.slice(0, fragment.header), ...inner, ...lines.slice(fragment.end + 1)].join("\n");
}
