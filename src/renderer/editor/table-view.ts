import { TableView } from "@tiptap/extension-table";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { addColumnAfter, addRowAfter, TableMap } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";

type Edge = "row" | "column";

const PLUS_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

/**
 * 표 화면. 열 너비 조절은 TableView 가 하고, 여기서는 표 아래·오른쪽 가장자리에
 * 행·열을 끝에 더하는 막대를 붙인다. 막대는 마우스를 올렸을 때만 보인다.
 */
export class DevNoteTableView extends TableView {
  private readonly edgeButtons: HTMLButtonElement[];

  constructor(node: ProseMirrorNode, cellMinWidth: number, view: EditorView, attributes?: Record<string, unknown>) {
    super(node, cellMinWidth, view, attributes);
    const scroller = this.dom;
    scroller.classList.add("table-scroll");

    const frame = document.createElement("div");
    frame.className = "table-block";
    this.edgeButtons = (["row", "column"] as const).map((edge) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = edge === "row" ? "table-add-row" : "table-add-column";
      button.setAttribute("aria-label", edge === "row" ? "행 추가" : "열 추가");
      button.title = edge === "row" ? "아래에 행 추가" : "오른쪽에 열 추가";
      button.contentEditable = "false";
      button.innerHTML = PLUS_ICON;
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
        this.extend(view, edge);
      });
      return button;
    });
    frame.append(scroller, ...this.edgeButtons);
    this.dom = frame;
  }

  stopEvent(event: Event): boolean {
    return this.edgeButtons.some((button) => button.contains(event.target as Node));
  }

  /** 끝 행 아래 또는 끝 열 오른쪽에 하나 더하고, 새 칸으로 커서를 옮긴다. */
  private extend(view: EditorView, edge: Edge): void {
    const tablePos = view.posAtDOM(this.contentDOM, 0) - 1;
    const table = view.state.doc.nodeAt(tablePos);
    if (table === null || table.type.name !== "table") return;

    const map = TableMap.get(table);
    const anchorCell = edge === "row" ? map.map[map.map.length - map.width] : map.map[map.width - 1];
    if (anchorCell === undefined) return;
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(tablePos + 1 + anchorCell + 1))));
    (edge === "row" ? addRowAfter : addColumnAfter)(view.state, view.dispatch);

    const grown = view.state.doc.nodeAt(tablePos);
    if (grown !== null) {
      const next = TableMap.get(grown);
      const target = edge === "row" ? next.map[next.map.length - next.width] : next.map[next.width - 1];
      if (target !== undefined) {
        view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(tablePos + 1 + target + 1))));
      }
    }
    view.focus();
  }
}
