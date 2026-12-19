import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { cellConditionMet, columnLetters, formulaText, hasNumberFormat, parseCellCondition, parseCellNumber, plainAddress } from "@shared/table-formula/index.js";
import {
  cellGridPosition,
  cellNumberFormat,
  cellSource,
  cellText,
  documentTables,
  hasConditionCell,
  hasSourceCell,
  isCell,
  replaceCellText,
  sheetOf,
  tableCells,
} from "./table-formula-cells.js";
import { formulaReferences, gridRange, nextReferenceColor, rangeDecorations, type GridRange } from "./table-formula-ranges.js";

/**
 * 표 수식(설계서 9장 표). 칸 글은 보이는 결과이고, 커서가 든 칸만 식(서식을 입힌 친 숫자는 원래 글)을 보인다.
 * 칸을 나갈 때 고친 글이 = 로 시작하면 수식, '= 로 시작하면 글로 둔다(다시 들어가면 ' 를 붙여 보인다). 다른 칸이 바뀌면 그 표의 결과를 다시 쓴다.
 * 식을 고치는 동안 식의 주소와 가리키는 칸을 같은 색으로 칠한다. Esc 는 고친 것을 버리고 칸을 나가고, Enter 는 넣고 아래 칸으로 간다.
 * 결과 쓰기·식 보이기는 되돌리기 기록에 넣지 않는다 — 되돌리면 속성이 돌아가고 결과는 여기서 다시 쓴다
 */

interface FormulaState {
  /** 커서가 든 칸 노드 앞 위치 */
  readonly cellPos: number | null;
  /** 그 칸에 들어갈 때의 고칠 글. 나갈 때 바뀌었는지 본다 */
  readonly before: string | null;
  /** 식을 보여 둔 칸 */
  readonly shownPos: number | null;
  /** 주소를 넣으려고 끌고 있는 범위 */
  readonly drag: GridRange | null;
}

interface FormulaMeta {
  readonly shown?: number | null;
  readonly drag?: GridRange | null;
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

/** = 로 시작하는 글 칸. 고칠 때 ' 를 붙여 보인다 */
function isLiteralFormula(cell: ProseMirrorNode): boolean {
  return cellSource(cell) === null && cellText(cell).trimStart().startsWith("=");
}

/** 고칠 때 보일 글: 식, 서식 입힌 숫자의 원래 글, ' 를 붙인 = 글 */
function shownSource(cell: ProseMirrorNode): string | null {
  return cellSource(cell) ?? (isLiteralFormula(cell) ? `'${cellText(cell).trimStart()}` : null);
}

function editText(cell: ProseMirrorNode): string {
  return shownSource(cell) ?? cellText(cell);
}

/** 식이나 ' 를 붙인 = 글 */
function isFormulaText(text: string | null): boolean {
  const trimmed = text?.trimStart() ?? "";
  return trimmed.startsWith("=") || trimmed.startsWith("'=");
}

/**
 * 수식·서식 칸의 보일 글을 맞춘다. editing 칸은 showSource 면 식을 넣고 끝에 커서를 둔다.
 * 고친 것이 있으면 true
 */
function writeDisplays(tr: Transaction, editing: { readonly pos: number | null; readonly showSource: boolean }): boolean {
  const replacements: { pos: number; text: string }[] = [];
  let hitsChanged = false;
  for (const table of documentTables(tr.doc)) {
    const holdsEditing = editing.pos !== null && editing.pos > table.pos && editing.pos < table.pos + table.node.nodeSize;
    if (!holdsEditing && !hasSourceCell(table.node) && !hasConditionCell(table.node)) continue;
    const rows = tableCells(table.node, table.pos);
    const sheet = sheetOf(rows);
    for (const cell of rows.flat()) {
      // 조건부 색: 칸 숫자가 조건에 맞으면 data-when-hit. 크기가 그대로라 글 바꾸기 전에 자리를 그대로 쓴다
      const when = cell.node.attrs["when"];
      const condition = typeof when === "string" ? parseCellCondition(when) : null;
      const result = sheet.result(cell.row, cell.index);
      const hit = condition !== null && cellConditionMet(condition, result.number, result.display ?? cellText(cell.node)) ? "on" : null;
      if ((cell.node.attrs["when-hit"] ?? null) !== hit) {
        tr.setNodeMarkup(cell.pos, undefined, { ...cell.node.attrs, "when-hit": hit });
        hitsChanged = true;
      }
      const text = cellText(cell.node);
      if (cell.pos === editing.pos) {
        const shown = shownSource(cell.node);
        if (editing.showSource && shown !== null && text !== shown) replacements.push({ pos: cell.pos, text: shown });
        continue;
      }
      if (cellSource(cell.node) === null) continue;
      const display = sheet.result(cell.row, cell.index).display;
      if (display !== null && display !== text) replacements.push({ pos: cell.pos, text: display });
    }
  }
  if (replacements.length === 0) return hitsChanged;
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
  const text = raw.trim();
  // ' 는 고칠 때만 보이므로 고치지 않았어도 뗀다
  if (raw === before && !text.startsWith("'=")) return null;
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
  const cellUnder = (point: MouseEvent): { readonly row: number; readonly column: number } | null => {
    const element = document.elementFromPoint(point.clientX, point.clientY)?.closest("td, th") ?? null;
    const pos = element === null ? null : cellPosOfElement(view, element);
    const inTable = pos !== null && pos > table.pos && pos < table.pos + table.node.nodeSize;
    return inTable ? cellGridPosition(table.node, table.pos, pos) : null;
  };
  let range = gridRange(start, start);
  const showDrag = (drag: GridRange | null): void => {
    view.dispatch(view.state.tr.setMeta(formulaKey, { drag } satisfies FormulaMeta).setMeta("addToHistory", false));
  };
  const onMove = (move: MouseEvent): void => {
    const end = cellUnder(move);
    if (end === null) return;
    const next = gridRange(start, end);
    if (next.top === range.top && next.left === range.left && next.bottom === range.bottom && next.right === range.right) return;
    range = next;
    showDrag(range);
  };
  showDrag(range);
  window.addEventListener("mousemove", onMove);
  window.addEventListener(
    "mouseup",
    (up) => {
      window.removeEventListener("mousemove", onMove);
      const end = cellUnder(up);
      if (end !== null) range = gridRange(start, end);
      const single = range.top === range.bottom && range.left === range.right;
      const address = single
        ? plainAddress(range.top, range.left)
        : `${plainAddress(range.top, range.left)}:${plainAddress(range.bottom, range.right)}`;
      view.dispatch(view.state.tr.insertText(address, from, to).setMeta(formulaKey, { drag: null } satisfies FormulaMeta));
      view.focus();
    },
    { once: true },
  );
  return true;
}

/** 식을 고치는 칸의 Esc·Enter(Excel 과 같다). Esc 는 고친 것을 버리고 칸 전체를 고른다. Enter 는 넣고 아래 칸으로 간다(없으면 칸 전체를 고른다) */
function formulaKeys(view: EditorView, event: KeyboardEvent): boolean {
  if (event.key === "Enter") return commitFormulaEdit(view, event);
  if (event.key !== "Escape" || event.isComposing) return false;
  const state = formulaKey.getState(view.state);
  if (state?.cellPos === null || state === undefined) return false;
  const cell = view.state.doc.nodeAt(state.cellPos);
  if (!isCell(cell)) return false;
  const text = cellText(cell);
  if (!isFormulaText(text) && !isFormulaText(state.before)) return false;
  const tr = view.state.tr;
  if (state.before !== null && text !== state.before) replaceCellText(tr, state.cellPos, state.before);
  tr.setSelection(CellSelection.create(tr.doc, state.cellPos));
  view.dispatch(tr);
  return true;
}

function commitFormulaEdit(view: EditorView, event: KeyboardEvent): boolean {
  if (event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
  const state = formulaKey.getState(view.state);
  if (state?.cellPos === null || state === undefined) return false;
  const cell = view.state.doc.nodeAt(state.cellPos);
  if (!isCell(cell) || !isFormulaText(cellText(cell))) return false;
  const table = tableOf(view.state, state.cellPos);
  const map = TableMap.get(table.node);
  const rect = map.findCell(state.cellPos - table.pos - 1);
  const tr = view.state.tr;
  if (rect.bottom < map.height) {
    const belowPos = table.pos + 1 + map.map[rect.bottom * map.width + rect.left]!;
    const below = tr.doc.nodeAt(belowPos)!;
    tr.setSelection(TextSelection.create(tr.doc, belowPos + below.nodeSize - 2));
  } else {
    tr.setSelection(CellSelection.create(tr.doc, state.cellPos));
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** 오류 칸의 까닭(마우스를 올리면 보임)과, 식을 고치는 동안 표 위 열 글자·왼쪽 행 번호 */
function formulaDecorations(state: EditorState): DecorationSet {
  const editingPos = formulaKey.getState(state)?.cellPos ?? null;
  const decorations: Decoration[] = [];
  for (const table of documentTables(state.doc)) {
    if (!hasSourceCell(table.node)) continue;
    // 식이 든 표는 열 글자 자리를 늘 비워 둔다. 식 칸을 드나들 때 표가 움직이지 않는다
    decorations.push(Decoration.node(table.pos, table.pos + table.node.nodeSize, { class: "formula-table" }));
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
    // 식 글의 주소와 그 칸을 같은 색으로. 첫 문단 안의 주소만 글에 칠한다
    const text = editing.firstChild?.textContent ?? "";
    const lead = text.length - text.trimStart().length;
    const references = formulaReferences(text.trimStart());
    const textStart = editingPos + 2 + lead;
    for (const reference of references) {
      decorations.push(...rangeDecorations(table.node, table.pos, reference.range, reference.color));
      if (lead + reference.end <= text.length) {
        decorations.push(Decoration.inline(textStart + reference.start, textStart + reference.end, { class: `formula-ref-text formula-ref-${reference.color}` }));
      }
    }
    const drag = formulaKey.getState(state)?.drag ?? null;
    if (drag !== null) decorations.push(...rangeDecorations(table.node, table.pos, drag, nextReferenceColor(references)));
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
  // 누르는 동안에는 식을 보이지 않는다. 글과 열 글자 자리가 바뀌면 편집기가 뗄 때 밀린 화면에서 자리를 다시 읽는다
  let pressing = false;
  const onMouseDown = (view: EditorView, event: MouseEvent): boolean => {
    if (event.button === 0) {
      pressing = true;
      window.addEventListener(
        "mouseup",
        () => {
          pressing = false;
          if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta("addToHistory", false));
        },
        { once: true },
      );
    }
    return insertAddressOnClick(view, event);
  };
  return new Plugin<FormulaState>({
    key: formulaKey,
    state: {
      init: (_config, state) => {
        const cellPos = editingCellPos(state);
        const cell = cellPos === null ? null : state.doc.nodeAt(cellPos);
        return { cellPos, before: isCell(cell) ? editText(cell) : null, shownPos: isCell(cell) && shownSource(cell) === null ? cellPos : null, drag: null };
      },
      apply(tr, previous, _oldState, newState) {
        const cellPos = editingCellPos(newState);
        const meta = tr.getMeta(formulaKey) as FormulaMeta | undefined;
        const previousPos = mapped(tr, previous.cellPos);
        if (cellPos !== null && cellPos === previousPos) {
          const drag = meta !== undefined && "drag" in meta ? (meta.drag ?? null) : previous.drag;
          return { cellPos, before: previous.before, shownPos: meta?.shown ?? mapped(tr, previous.shownPos), drag };
        }
        const cell = cellPos === null ? null : newState.doc.nodeAt(cellPos);
        // 보일 식이 없는 칸은 보인 것으로 친다. 들어간 뒤 친 = 에 ' 를 붙이지 않는다
        const nothingToShow = isCell(cell) && shownSource(cell) === null;
        return { cellPos, before: isCell(cell) ? editText(cell) : null, shownPos: meta?.shown ?? (nothingToShow ? cellPos : null), drag: null };
      },
    },
    appendTransaction(transactions, oldState, newState) {
      const previous = formulaKey.getState(oldState)!;
      const current = formulaKey.getState(newState)!;
      let leftPos = previous.cellPos;
      for (const tr of transactions) leftPos = mapped(tr, leftPos);
      const left = leftPos !== null && leftPos !== current.cellPos;
      // 식을 보이기 전에 떠난 칸(누른 채 끌기 시작)은 고친 것이 없다. 보이던 결과를 친 글로 읽으면 식이 지워진다
      const wasShown = previous.shownPos === previous.cellPos;
      if (left && wasShown) {
        const commit = commitCell(newState, leftPos!, previous.before, current.cellPos);
        if (commit !== null) return commit;
      }
      const editing = current.cellPos === null ? null : newState.doc.nodeAt(current.cellPos);
      const needsSource = !pressing && isCell(editing) && shownSource(editing) !== null && current.shownPos !== current.cellPos;
      if (!left && !needsSource && !transactions.some((tr) => tr.docChanged)) return null;
      const tr = newState.tr;
      const changed = writeDisplays(tr, { pos: current.cellPos, showSource: needsSource });
      if (needsSource) tr.setMeta(formulaKey, { shown: current.cellPos } satisfies FormulaMeta);
      if (!changed && !needsSource) return null;
      return tr.setMeta("addToHistory", false);
    },
    props: {
      decorations: formulaDecorations,
      handleKeyDown: formulaKeys,
      handleDOMEvents: {
        mousedown: onMouseDown,
      },
    },
  });
}
