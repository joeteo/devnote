import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView, NodeView, ViewMutationRecord } from "@tiptap/pm/view";
import { roundToHundred } from "@shared/render/table-columns.js";
import { TableColumnResizer } from "./table-resize.js";
import { tableColumnPercents, writeColumnWidths } from "./table-widths.js";

/**
 * 표 화면. 표는 늘 본문 폭이고 열 너비는 % 다(colgroup). 열 경계 끌기는 TableColumnResizer 가 한다.
 * 행·열 더하기는 우클릭 메뉴와 마지막 칸의 Tab 으로 한다.
 */
export class DevNoteTableView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly table: HTMLTableElement;
  private readonly colgroup: HTMLTableColElement;
  private readonly resizer: TableColumnResizer;

  constructor(
    private node: ProseMirrorNode,
    view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom = document.createElement("div");
    this.dom.className = "table-block";
    this.table = this.dom.appendChild(document.createElement("table"));
    this.colgroup = this.table.appendChild(document.createElement("colgroup"));
    this.contentDOM = this.table.appendChild(document.createElement("tbody"));
    this.renderColumns(tableColumnPercents(node));

    this.resizer = new TableColumnResizer({
      view,
      frame: this.dom,
      table: this.table,
      percents: () => tableColumnPercents(this.node),
      preview: (percents) => this.renderColumns(percents),
      commit: (percents) => {
        const pos = this.getPos();
        if (pos === undefined) return;
        const tr = view.state.tr;
        if (writeColumnWidths(tr, pos, this.node, roundToHundred(percents))) view.dispatch(tr);
      },
    });
  }

  update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.renderColumns(tableColumnPercents(node));
    return true;
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    return mutation.type !== "selection" && !this.contentDOM.contains(mutation.target);
  }

  destroy(): void {
    this.resizer.destroy();
  }

  private renderColumns(percents: readonly number[]): void {
    while (this.colgroup.children.length > percents.length) this.colgroup.lastElementChild?.remove();
    while (this.colgroup.children.length < percents.length) this.colgroup.append(document.createElement("col"));
    percents.forEach((percent, index) => {
      (this.colgroup.children[index] as HTMLElement).style.width = `${percent}%`;
    });
  }
}
