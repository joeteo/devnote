import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { columnLetters, formulaText, hasNumberFormat, parseCellNumber, plainAddress } from "@shared/table-formula/index.js";
import {
  cellGridPosition,
  cellNumberFormat,
  cellSource,
  cellText,
  documentTables,
  hasSourceCell,
  isCell,
  replaceCellText,
  sheetOf,
  tableCells,
} from "./table-formula-cells.js";

/**
 * 표 수식(설계서 9장 표). 칸 글은 보이는 결과이고, 커서가 든 칸만 식(서식을 입힌 친 숫자는 원래 글)을 보인다.
 * 칸을 나갈 때 고친 글이 = 로 시작하면 수식, '= 로 시작하면 글로 둔다. 다른 칸이 바뀌면 그 표의 결과를 다시 쓴다.
 * 결과 쓰기·식 보이기는 되돌리기 기록에 넣지 않는다 — 되돌리면 속성이 돌아가고 결과는 여기서 다시 쓴다
 */

interface FormulaState {
  /** 커서가 든 칸 노드 앞 위치 */
  readonly cellPos: number | null;
  /** 그 칸에 들어갈 때의 고칠 글. 나갈 때 바뀌었는지 본다 */
  readonly before: string | null;
  /** 식을 보여 둔 칸 */
  readonly shownPos: number | null;
}

const formulaKey = new PluginKey<FormulaState>("tableFormula");

/** 커서가 칸 하나 안에 있으면 그 칸 노드 앞 위치 */
function editingCellPos(state: EditorState): number | null {
  const { selection } = state;
  if (selection instanceof CellSelection) return null;
  const { $from, $to } = selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if (!isCell($from.node(depth))) continue;
    return $to.pos >= $from.start(depth) && $to.pos <= $from.end(depth) ? $from.before(depth) : null;
  }
  return null;
}

function mapped(tr: Transaction, pos: number | null): number | null {
  if (pos === null) return null;
  const result = tr.mapping.mapResult(pos);
  return result.deleted ? null : result.pos;
}

function editText(cell: ProseMirrorNode): string {
  return cellSource(cell) ?? cellText(cell);
}

/**
 * 수식·서식 칸의 보일 글을 맞춘다. editing 칸은 showSource 면 식을 넣고 끝에 커서를 둔다.
 * 고친 것이 있으면 true
 */
function writeDisplays(tr: Transaction, editing: { readonly pos: number | null; readonly showSource: boolean }): boolean {
  const replacements: { pos: number; text: string }[] = [];
  for (const table of documentTables(tr.doc)) {
    if (!hasSourceCell(table.node)) continue;
    const rows = tableCells(table.node, table.pos);
    const sheet = sheetOf(rows);
    for (const cell of rows.flat()) {
      const source = cellSource(cell.node);
      if (source === null) continue;
      const text = cellText(cell.node);
      if (cell.pos === editing.pos) {
        if (editing.showSource && text !== source) replacements.push({ pos: cell.pos, text: source });
        continue;
      }
      const display = sheet.result(cell.row, cell.index).display;
      if (display !== null && display !== text) replacements.push({ pos: cell.pos, text: display });
    }
  }
  if (replacements.length === 0) return false;
  replacements.sort((a, b) => b.pos - a.pos);
  let editingStep: number | null = null;
  for (const { pos, text } of replacements) {
    replaceCellText(tr, pos, text);
    if (pos === editing.pos) editingStep = tr.steps.length;
  }
  if (editingStep !== null && editing.pos !== null) {
    const pos = tr.mapping.slice(editingStep).map(editing.pos);
    const cell = tr.doc.nodeAt(pos);
    if (isCell(cell)) tr.setSelection(TextSelection.create(tr.doc, pos + cell.nodeSize - 2));
  }
  return true;
}

/** 나간 칸의 고친 글을 수식·서식 칸 속성으로 굳힌다. 바뀐 것이 없으면 null */
function commitCell(state: EditorState, cellPos: number, before: string | null, editingPos: number | null): Transaction | null {
  const cell = state.doc.nodeAt(cellPos);
  if (!isCell(cell)) return null;
  const raw = cellText(cell);
  if (raw === before) return null;
  const text = raw.trim();
  const tr = state.tr;
  const attrs = { ...cell.attrs };
  if (text.startsWith("'=")) {
    attrs["formula"] = null;
    attrs["value"] = null;
    tr.setNodeMarkup(cellPos, undefined, attrs);
    if (cell.firstChild?.textContent.startsWith("'") === true) tr.delete(cellPos + 2, cellPos + 3);
  } else if (text.startsWith("=")) {
    attrs["formula"] = text.replace(/\s*\n\s*/g, " ");
    attrs["value"] = null;
    tr.setNodeMarkup(cellPos, undefined, attrs);
  } else {
    const keepsNumber = parseCellNumber(text) !== null && hasNumberFormat(cellNumberFormat(cell));
    attrs["formula"] = null;
    attrs["value"] = keepsNumber ? text : null;
    if (attrs["formula"] === cell.attrs["formula"] && attrs["value"] === cell.attrs["value"]) return null;
    tr.setNodeMarkup(cellPos, undefined, attrs);
  }
  writeDisplays(tr, { pos: editingPos, showSource: false });
  return tr;
}

/** 식을 고치는 중에 다른 칸을 누르면 그 칸 주소를 넣는 자리인가: 커서 앞이 = · 연산자 · ( · , · : */
const ADDRESS_AFTER = /[=+\-*/(,:&|^~<>]\s*$/;

function cellPosOfElement(view: EditorView, element: Element): number | null {
  if (!view.dom.contains(element)) return null;
  const inside = view.state.doc.resolve(view.posAtDOM(element, 0));
  for (let depth = inside.depth; depth > 0; depth -= 1) if (isCell(inside.node(depth))) return inside.before(depth);
  return null;
}

/** 고치는 칸의 표와 그 앞 위치 */
function tableOf(state: EditorState, cellPos: number): { readonly node: ProseMirrorNode; readonly pos: number } {
  const $cell = state.doc.resolve(cellPos);
  return { node: $cell.node($cell.depth - 1), pos: $cell.before($cell.depth - 1) };
}

/** 고치는 식의 표 칸을 누르면(끌면 범위) 주소를 커서 자리에 넣는다 */
function insertAddressOnClick(view: EditorView, event: MouseEvent): boolean {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
  const editingPos = formulaKey.getState(view.state)?.cellPos ?? null;
  if (editingPos === null) return false;
  const editing = view.state.doc.nodeAt(editingPos);
  if (!isCell(editing) || !cellText(editing).trimStart().startsWith("=")) return false;
  const target = event.target instanceof Element ? event.target.closest("td, th") : null;
  const targetPos = target === null ? null : cellPosOfElement(view, target);
  if (targetPos === null || targetPos === editingPos) return false;
  const table = tableOf(view.state, editingPos);
  if (targetPos < table.pos || targetPos > table.pos + table.node.nodeSize) return false;
  const { from, to } = view.state.selection;
  if (!ADDRESS_AFTER.test(view.state.doc.textBetween(editingPos + 1, from, "\n"))) return false;

  event.preventDefault();
  const start = cellGridPosition(table.node, table.pos, targetPos);
  window.addEventListener(
    "mouseup",
    (up) => {
      const element = document.elementFromPoint(up.clientX, up.clientY)?.closest("td, th") ?? null;
      const endPos = element === null ? null : cellPosOfElement(view, element);
      const inTable = endPos !== null && endPos > table.pos && endPos < table.pos + table.node.nodeSize;
      const end = inTable ? cellGridPosition(table.node, table.pos, endPos) : start;
      const address =
        end.row === start.row && end.column === start.column
          ? plainAddress(start.row, start.column)
          : `${plainAddress(Math.min(start.row, end.row), Math.min(start.column, end.column))}:${plainAddress(Math.max(start.row, end.row), Math.max(start.column, end.column))}`;
      view.dispatch(view.state.tr.insertText(address, from, to));
      view.focus();
    },
    { once: true },
  );
  return true;
}

/** 오류 칸의 까닭(마우스를 올리면 보임)과, 식을 고치는 동안 표 위 열 글자·왼쪽 행 번호 */
function formulaDecorations(state: EditorState): DecorationSet {
  const editingPos = formulaKey.getState(state)?.cellPos ?? null;
  const decorations: Decoration[] = [];
  for (const table of documentTables(state.doc)) {
    if (!hasSourceCell(table.node)) continue;
    const rows = tableCells(table.node, table.pos);
    const sheet = sheetOf(rows);
    for (const cell of rows.flat()) {
      const { problem } = sheet.result(cell.row, cell.index);
      if (problem === null || cell.pos === editingPos) continue;
      decorations.push(Decoration.node(cell.pos, cell.pos + cell.node.nodeSize, { class: "formula-error", title: formulaText().problem(problem) }));
    }
  }
  const editing = editingPos === null ? null : state.doc.nodeAt(editingPos);
  if (editingPos !== null && isCell(editing) && cellText(editing).trimStart().startsWith("=")) {
    const table = tableOf(state, editingPos);
    decorations.push(Decoration.node(table.pos, table.pos + table.node.nodeSize, { class: "formula-referencing" }));
    const map = TableMap.get(table.node);
    const labelled = new Set<number>();
    for (let column = 0; column < map.width; column += 1) {
      const offset = map.map[column]!;
      if (labelled.has(offset)) continue;
      labelled.add(offset);
      const node = table.node.nodeAt(offset)!;
      const pos = table.pos + 1 + offset;
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { "data-column-label": columnLetters(column) }));
    }
    const rowLabelled = new Set<number>();
    for (let row = 0; row < map.height; row += 1) {
      const offset = map.map[row * map.width]!;
      if (rowLabelled.has(offset)) continue;
      rowLabelled.add(offset);
      const node = table.node.nodeAt(offset)!;
      const pos = table.pos + 1 + offset;
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { "data-row-label": String(row + 1) }));
    }
  }
  return DecorationSet.create(state.doc, decorations);
}

export function tableFormulas(): Plugin<FormulaState> {
  return new Plugin<FormulaState>({
    key: formulaKey,
    state: {
      init: (_config, state) => {
        const cellPos = editingCellPos(state);
        const cell = cellPos === null ? null : state.doc.nodeAt(cellPos);
        return { cellPos, before: isCell(cell) ? editText(cell) : null, shownPos: null };
      },
      apply(tr, previous, _oldState, newState) {
        const cellPos = editingCellPos(newState);
        const meta = tr.getMeta(formulaKey) as { readonly shown: number } | undefined;
        const previousPos = mapped(tr, previous.cellPos);
        if (cellPos !== null && cellPos === previousPos) {
          return { cellPos, before: previous.before, shownPos: meta?.shown ?? mapped(tr, previous.shownPos) };
        }
        const cell = cellPos === null ? null : newState.doc.nodeAt(cellPos);
        return { cellPos, before: isCell(cell) ? editText(cell) : null, shownPos: meta?.shown ?? null };
      },
    },
    appendTransaction(transactions, oldState, newState) {
      const previous = formulaKey.getState(oldState)!;
      const current = formulaKey.getState(newState)!;
      let leftPos = previous.cellPos;
      for (const tr of transactions) leftPos = mapped(tr, leftPos);
      const left = leftPos !== null && leftPos !== current.cellPos;
      if (left) {
        const commit = commitCell(newState, leftPos!, previous.before, current.cellPos);
        if (commit !== null) return commit;
      }
      const editing = current.cellPos === null ? null : newState.doc.nodeAt(current.cellPos);
      const needsSource = isCell(editing) && cellSource(editing) !== null && current.shownPos !== current.cellPos;
      if (!left && !needsSource && !transactions.some((tr) => tr.docChanged)) return null;
      const tr = newState.tr;
      const changed = writeDisplays(tr, { pos: current.cellPos, showSource: needsSource });
      if (needsSource) tr.setMeta(formulaKey, { shown: current.cellPos });
      if (!changed && !needsSource) return null;
      return tr.setMeta("addToHistory", false);
    },
    props: {
      decorations: formulaDecorations,
      handleDOMEvents: {
        mousedown: insertAddressOnClick,
      },
    },
  });
}
