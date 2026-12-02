import type { EditorView } from "@tiptap/pm/view";

/** 열 경계에서 이만큼(px) 안이면 끌 수 있다 */
const HANDLE_REACH = 3;
/** 끌어서 줄일 수 있는 열의 최소 폭(px) */
const MIN_COLUMN_PX = 40;

export interface ColumnResizeHost {
  readonly view: EditorView;
  /** 손잡이 선을 얹는 틀(position: relative) */
  readonly frame: HTMLElement;
  readonly table: HTMLTableElement;
  /** 지금 열 너비(%, 합 100) */
  percents(): number[];
  /** 끄는 동안 화면에만 그린다 */
  preview(percents: readonly number[]): void;
  /** 놓으면 저장한다 */
  commit(percents: readonly number[]): void;
}

/**
 * 열 경계 끌기. 양옆 두 열끼리만 폭을 주고받아 표 전체 폭은 그대로다.
 * 경계 바로 위에서만 잡히고, 칸 안을 누르는 것은 편집기로 넘긴다.
 */
export class TableColumnResizer {
  private readonly line: HTMLDivElement;
  /** 마우스가 올라간 경계: 왼쪽 열 번호. 없으면 null */
  private hovered: number | null = null;
  private dragging = false;

  constructor(private readonly host: ColumnResizeHost) {
    this.line = document.createElement("div");
    this.line.className = "table-column-handle";
    this.line.contentEditable = "false";
    host.frame.append(this.line);
    host.frame.addEventListener("mousemove", this.onHover);
    host.frame.addEventListener("mouseleave", this.onLeave);
    host.frame.addEventListener("mousedown", this.onPress);
  }

  destroy(): void {
    this.host.frame.removeEventListener("mousemove", this.onHover);
    this.host.frame.removeEventListener("mouseleave", this.onLeave);
    this.host.frame.removeEventListener("mousedown", this.onPress);
  }

  /** 열 사이 경계들의 화면 x */
  private borders(percents: readonly number[]): number[] {
    const rect = this.host.table.getBoundingClientRect();
    let sum = 0;
    return percents.slice(0, -1).map((percent) => {
      sum += percent;
      return rect.left + (rect.width * sum) / 100;
    });
  }

  private readonly onHover = (event: MouseEvent): void => {
    if (this.dragging) return;
    const rect = this.host.table.getBoundingClientRect();
    if (event.clientY < rect.top || event.clientY > rect.bottom) return this.show(null);
    const index = this.borders(this.host.percents()).findIndex((x) => Math.abs(event.clientX - x) <= HANDLE_REACH);
    this.show(index === -1 ? null : index);
  };

  private readonly onLeave = (): void => {
    if (!this.dragging) this.show(null);
  };

  /** 경계 손잡이 선을 보이거나 숨긴다 */
  private show(border: number | null, percents: readonly number[] = this.host.percents()): void {
    this.hovered = border;
    this.host.frame.classList.toggle("column-resize-hover", border !== null);
    if (border === null) return;
    const frameRect = this.host.frame.getBoundingClientRect();
    const x = this.borders(percents)[border] ?? 0;
    Object.assign(this.line.style, {
      left: `${x - frameRect.left - 1}px`,
      top: `${this.host.table.offsetTop}px`,
      height: `${this.host.table.offsetHeight}px`,
    });
  }

  private readonly onPress = (event: MouseEvent): void => {
    const border = this.hovered;
    if (border === null || event.button !== 0 || !this.host.view.editable) return;
    // 편집기(커서 놓기·칸 고르기)에 넘기지 않는다
    event.preventDefault();
    event.stopPropagation();

    const start = this.host.percents();
    const startX = event.clientX;
    const tableWidth = this.host.table.getBoundingClientRect().width;
    const minimum = Math.min((MIN_COLUMN_PX / tableWidth) * 100, (start[border]! + start[border + 1]!) / 2);
    let current = start;
    this.dragging = true;
    document.body.classList.add("table-column-dragging");

    const onMove = (move: MouseEvent): void => {
      const pair = start[border]! + start[border + 1]!;
      const left = Math.min(Math.max(start[border]! + ((move.clientX - startX) / tableWidth) * 100, minimum), pair - minimum);
      current = start.map((percent, index) => (index === border ? left : index === border + 1 ? pair - left : percent));
      this.host.preview(current);
      this.show(border, current);
    };
    const onUp = (): void => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.classList.remove("table-column-dragging");
      this.dragging = false;
      if (current !== start) this.host.commit(current);
      this.show(null);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
}
