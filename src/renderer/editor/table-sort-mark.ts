import { Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TABLE_SORT_META, sortRows } from "./table-data-commands.js";

/**
 * 정렬 표시(머리글 칸의 data-sort ▲▼). 표시가 늘 "지금 이 열로 정렬된 상태" 를 뜻하게, 사용자가 그 표를 고치면 지운다.
 * 표시를 누르면 반대 방향으로 다시 정렬한다.
 */

/** 표시 자리(머리글 칸 오른쪽 끝)의 폭. editor.css 의 th[data-sort] 여백과 맞춘다 */
const MARK_WIDTH = 20;

/** 사용자가 바꾼 자리(마지막 문서 기준). 정렬 자체·덧붙은 바꿈(수식 결과 쓰기 등)·되돌리기는 뺀다 */
function editedRanges(transactions: readonly Transaction[]): { from: number; to: number }[] {
  let ranges: { from: number; to: number }[] = [];
  for (const tr of transactions) {
    ranges = ranges.map((range) => ({ from: tr.mapping.map(range.from, -1), to: tr.mapping.map(range.to, 1) }));
    if (!tr.docChanged || tr.getMeta(TABLE_SORT_META) === true || tr.getMeta("appendedTransaction") !== undefined || tr.getMeta("history$") !== undefined) continue;
    tr.steps.forEach((step, index) => {
      const after = tr.mapping.slice(index + 1);
      step.getMap().forEach((_oldFrom, _oldTo, from, to) => ranges.push({ from: after.map(from, -1), to: after.map(to, 1) }));
    });
  }
  return ranges;
}

/** 자리를 품거나 그 안에 든 표의 앞 위치 */
function tablesAround(doc: ProseMirrorNode, from: number, to: number): Set<number> {
  const tables = new Set<number>();
  const $from = doc.resolve(Math.min(from, doc.content.size));
  for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type.name === "table") tables.add($from.before(depth));
  doc.nodesBetween(Math.min(from, doc.content.size), Math.min(Math.max(from, to), doc.content.size), (node, pos) => {
    if (node.type.name === "table") tables.add(pos);
    return node.type.name !== "table";
  });
  return tables;
}

export function tableSortMarks(): Plugin {
  return new Plugin({
    appendTransaction(transactions, _oldState, newState) {
      const ranges = editedRanges(transactions);
      if (ranges.length === 0) return null;
      const tr = newState.tr;
      for (const tablePos of new Set(ranges.flatMap((range) => [...tablesAround(newState.doc, range.from, range.to)]))) {
        const table = newState.doc.nodeAt(tablePos);
        table?.descendants((node, offset) => {
          if (node.attrs["sort"] !== undefined && node.attrs["sort"] !== null) tr.setNodeMarkup(tablePos + 1 + offset, undefined, { ...node.attrs, sort: null });
          return node.type.name === "table_row" || node.type.name === "tableRow";
        });
      }
      return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
    },
    props: {
      handleDOMEvents: {
        mousedown(view, event) {
          const header = event.target instanceof Element ? event.target.closest<HTMLElement>("th[data-sort]") : null;
          if (header === null || !view.dom.contains(header) || event.button !== 0) return false;
          if (header.getBoundingClientRect().right - event.clientX > MARK_WIDTH) return false;
          event.preventDefault();
          const inside = view.posAtDOM(header, 0);
          view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(inside))));
          const tr = view.state.tr;
          if (sortRows(view.state, tr, header.dataset["sort"] === "asc" ? "descending" : "ascending")) view.dispatch(tr);
          return true;
        },
      },
    },
  });
}
