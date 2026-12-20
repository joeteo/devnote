import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { columnPercents, roundToHundred } from "@shared/render/table-columns.js";

/**
 * 표 열 너비(%)를 칸 속성 colwidth 에 둔다. 병합 칸은 걸친 열마다 하나씩 담는다.
 * 열을 더하거나 지우면 tableWidthSync 가 합 100 으로 다시 나눠 모든 칸에 같은 값을 적는다.
 */

function cellsOf(table: ProseMirrorNode): { readonly offset: number; readonly column: number; readonly cell: ProseMirrorNode }[] {
  const map = TableMap.get(table);
  return map.cellsInRect({ left: 0, top: 0, right: map.width, bottom: map.height }).flatMap((offset) => {
    const cell = table.nodeAt(offset);
    return cell === null ? [] : [{ offset, column: map.colCount(offset), cell }];
  });
}

/** 열마다 칸에 적힌 너비. 적힌 것이 없으면 null */
export function tableColumnWidths(table: ProseMirrorNode): (number | null)[] {
  const widths: (number | null)[] = new Array<number | null>(TableMap.get(table).width).fill(null);
  for (const { column, cell } of cellsOf(table)) {
    const listed = cell.attrs["colwidth"] as number[] | null;
    const span = cell.attrs["colspan"] as number;
    for (let index = 0; index < span; index += 1) {
      const width = listed?.[index];
      if (widths[column + index] === null && width !== undefined && width > 0) widths[column + index] = width;
    }
  }
  return widths;
}

/** 지금 화면의 열 너비(%, 합 100). 정한 적 없으면 균등 */
export function tableColumnPercents(table: ProseMirrorNode): number[] {
  const columns = TableMap.get(table).width;
  return columnPercents(tableColumnWidths(table)) ?? new Array<number>(columns).fill(100 / columns);
}

/** 모든 칸의 colwidth 를 열 너비에 맞춘다. 바꾼 것이 있으면 true */
export function writeColumnWidths(tr: Transaction, tablePos: number, table: ProseMirrorNode, percents: readonly number[]): boolean {
  let changed = false;
  for (const { offset, column, cell } of cellsOf(table)) {
    const span = cell.attrs["colspan"] as number;
    const next = percents.slice(column, column + span);
    const current = cell.attrs["colwidth"] as number[] | null;
    if (current !== null && current.length === next.length && current.every((width, index) => width === next[index])) continue;
    tr.setNodeMarkup(tablePos + 1 + offset, null, { ...cell.attrs, colwidth: next });
    changed = true;
  }
  return changed;
}

/** left 이상 right 미만 열의 너비 합을 그 열들에 똑같이 나눈다. 나머지는 앞 열부터 1씩. 다른 열은 그대로 */
export function equalizedPercents(percents: readonly number[], left: number, right: number): number[] {
  const whole = roundToHundred(percents);
  const count = right - left;
  const total = whole.slice(left, right).reduce((sum, width) => sum + width, 0);
  return whole.map((width, column) => (column < left || column >= right ? width : Math.floor(total / count) + (column - left < total % count ? 1 : 0)));
}

/** 열을 더하거나 지운 뒤 너비를 합 100 으로 다시 맞춘다. 너비를 정한 적 없는 표는 그대로(균등) */
export function tableWidthSync(): Plugin {
  return new Plugin({
    key: new PluginKey("tableWidthSync"),
    appendTransaction(transactions, _previous, state) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;
      const tr = state.tr;
      let changed = false;
      state.doc.descendants((node, pos) => {
        if (node.type.spec["tableRole"] !== "table") return node.isBlock;
        const percents = columnPercents(tableColumnWidths(node));
        if (percents !== null && writeColumnWidths(tr, pos, node, percents)) changed = true;
        return false;
      });
      return changed ? tr : null;
    },
  });
}
