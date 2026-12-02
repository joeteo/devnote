import { Table, TableCell, TableHeader, TableRow, type TableOptions } from "@tiptap/extension-table";
import type { Extensions } from "@tiptap/core";
import { CELL_VERTICAL_ALIGNMENTS, HIGHLIGHT_COLORS } from "@shared/schema/index.js";
import { parseColumnWidths } from "@shared/render/table-columns.js";
import { DevNoteTableView } from "./table-view.js";
import { tablePointer } from "./table-pointer.js";
import { tableWidthSync } from "./table-widths.js";

/**
 * 표. 저장 형식은 table>thead/tbody>tr>th/td, 칸 안은 인라인이다.
 * 편집기에서는 칸마다 문단을 두고, 그 차이는 schema-bridge 가 흡수한다.
 * 표는 늘 본문 폭이고 열 너비는 % 다(table-widths).
 */

export type CellBackground = (typeof HIGHLIGHT_COLORS)[number];
export type CellVerticalAlign = (typeof CELL_VERTICAL_ALIGNMENTS)[number];

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableCellFormat: {
      /** null 이면 배경색을 지운다. 고른 칸 모두에 적용한다. */
      setCellBackground: (color: CellBackground | null) => ReturnType;
    };
  }
}

function alignOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-align");
  return value === "center" || value === "right" ? value : null;
}

function verticalAlignOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-valign");
  return value !== null && (CELL_VERTICAL_ALIGNMENTS as readonly string[]).includes(value) ? value : null;
}

function backgroundOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-bg");
  return value !== null && (HIGHLIGHT_COLORS as readonly string[]).includes(value) ? value : null;
}

/** 칸 속성을 저장 형식 이름(data-*)으로 읽고 쓴다. 열 너비는 colwidth(편집 명령이 병합·나누기 때 맞춘다) ↔ data-width(%) */
function storedCellAttributes() {
  return {
    colspan: { default: 1 },
    rowspan: { default: 1 },
    colwidth: {
      default: null,
      parseHTML: (element: HTMLElement) => parseColumnWidths(element.getAttribute("data-width")),
      renderHTML: (attributes: Record<string, unknown>) => {
        const widths = attributes["colwidth"];
        return Array.isArray(widths) && widths.length > 0 && widths.every((width) => typeof width === "number" && width > 0)
          ? { "data-width": widths.map((width: number) => Math.round(width)).join(",") }
          : {};
      },
    },
    align: {
      default: null,
      parseHTML: alignOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["align"] ? { "data-align": attributes["align"] as string } : {},
    },
    valign: {
      default: null,
      parseHTML: verticalAlignOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["valign"] ? { "data-valign": attributes["valign"] as string } : {},
    },
    background: {
      default: null,
      parseHTML: backgroundOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["background"] ? { "data-bg": attributes["background"] as string } : {},
    },
  };
}

const StoredTableCell = TableCell.extend({
  content: "paragraph+",
  addAttributes: storedCellAttributes,
});

const StoredTableHeader = TableHeader.extend({
  content: "paragraph+",
  addAttributes: storedCellAttributes,
});

/** interactive: 화면(열 너비 끌기·칸 누르기)을 붙인다. 단위 시험(jsdom)은 끈다 */
const StoredTable = Table.extend<TableOptions & { interactive: boolean }>({
  /** 열 너비는 칸의 data-width 에 있다. colgroup 은 화면용이라 내보내지 않는다. */
  renderHTML() {
    return ["table", ["tbody", 0]];
  },

  addOptions() {
    return { ...this.parent!(), interactive: false };
  },

  addNodeView() {
    if (!this.options.interactive) return null;
    return ({ node, view, getPos }) => new DevNoteTableView(node, view, getPos);
  },

  addProseMirrorPlugins() {
    const plugins = [...(this.parent?.() ?? []), tableWidthSync()];
    return this.options.interactive ? [...plugins, tablePointer()] : plugins;
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setCellBackground:
        (color) =>
        ({ commands }) =>
          commands.setCellAttribute("background", color),
    };
  },
});

export function tableExtensions(interactive: boolean): Extensions {
  return [StoredTable.configure({ interactive, resizable: false }), TableRow, StoredTableHeader, StoredTableCell];
}
