import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";
import { Decoration } from "@tiptap/pm/view";
import { tokenize } from "@shared/table-formula/index.js";

/** 표 안 칸 범위(행·열, 양 끝 포함) */
export interface GridRange {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
}

/** 식 안 주소 하나: 식 글 안 자리, 가리키는 범위, 색 번호 */
export interface FormulaReference {
  readonly start: number;
  readonly end: number;
  readonly range: GridRange;
  readonly color: number;
}

export const REFERENCE_COLORS = 6;

export function gridRange(a: { readonly row: number; readonly column: number }, b: { readonly row: number; readonly column: number }): GridRange {
  return { top: Math.min(a.row, b.row), left: Math.min(a.column, b.column), bottom: Math.max(a.row, b.row), right: Math.max(a.column, b.column) };
}

/** "=" 로 시작하는 식의 주소들. 같은 범위는 같은 색. 아직 읽을 수 없는 식이면 빈 목록 */
export function formulaReferences(formula: string): FormulaReference[] {
  let tokens: ReturnType<typeof tokenize>;
  try {
    tokens = tokenize(formula.slice(1), 1);
  } catch {
    return [];
  }
  const colors = new Map<string, number>();
  const references: FormulaReference[] = [];
  for (const token of tokens) {
    let range: GridRange;
    if (token.kind === "reference") range = gridRange(token.address, token.address);
    else if (token.kind === "range") range = gridRange(token.from, token.to);
    else continue;
    const key = `${range.top},${range.left},${range.bottom},${range.right}`;
    const color = colors.get(key) ?? colors.size % REFERENCE_COLORS;
    colors.set(key, color);
    references.push({ start: token.start, end: token.end, range, color });
  }
  return references;
}

/** 다음 주소가 받을 색 번호 */
export function nextReferenceColor(references: readonly FormulaReference[]): number {
  return new Set(references.map((reference) => reference.color)).size % REFERENCE_COLORS;
}

/** 범위 칸에 색 바탕과 범위 바깥 테두리. tablePos 는 표 노드 앞 위치 */
export function rangeDecorations(table: ProseMirrorNode, tablePos: number, range: GridRange, color: number): Decoration[] {
  const map = TableMap.get(table);
  const seen = new Set<number>();
  const decorations: Decoration[] = [];
  for (let row = range.top; row <= Math.min(range.bottom, map.height - 1); row += 1) {
    for (let column = range.left; column <= Math.min(range.right, map.width - 1); column += 1) {
      const offset = map.map[row * map.width + column]!;
      if (seen.has(offset)) continue;
      seen.add(offset);
      const rect = map.findCell(offset);
      const edges: string[] = [];
      if (rect.top <= range.top) edges.push("inset 0 2px 0 var(--formula-ref)");
      if (rect.bottom - 1 >= range.bottom) edges.push("inset 0 -2px 0 var(--formula-ref)");
      if (rect.left <= range.left) edges.push("inset 2px 0 0 var(--formula-ref)");
      if (rect.right - 1 >= range.right) edges.push("inset -2px 0 0 var(--formula-ref)");
      const pos = tablePos + 1 + offset;
      const style = edges.length === 0 ? "" : `box-shadow: ${edges.join(", ")}`;
      decorations.push(Decoration.node(pos, pos + table.nodeAt(offset)!.nodeSize, { class: `formula-ref-cell formula-ref-${color}`, style }));
    }
  }
  return decorations;
}
