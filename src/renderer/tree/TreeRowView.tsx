import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ChevronDown, ChevronRight, FileText, TriangleAlert } from "lucide-react";
import type { CSSProperties, MouseEvent } from "react";
import { AiHiddenIcon } from "./AiHiddenIcon.js";
import { TreeNameInput } from "./TreeNameInput.js";
import { noteCountTitle, type TreeRow } from "./tree-model.js";
import { useUnreadableStore } from "../shell/unreadable-store.js";
import { treeText } from "./messages/index.js";

export const ROW_HEIGHT = 28;
export const BASE_INDENT = 8;
export const INDENT_PER_LEVEL = 12;
/** 카테고리 화살표 폭만큼 노트 이름을 밀어 같은 레벨의 이름 시작점을 맞춘다. */
export const CHEVRON_SPACE = 16;

export interface DropPayload {
  readonly targetPath: string;
}

export interface TreeRowViewProps {
  readonly row: TreeRow;
  readonly rowId: string;
  readonly top: number;
  readonly expanded: boolean;
  readonly selected: boolean;
  readonly focused: boolean;
  readonly dropTarget: boolean;
  /** 순서 바꾸기로 이 줄 위·아래에 넣을 자리 */
  readonly dropLine: "before" | "after" | null;
  readonly renaming: boolean;
  readonly onClick: (event: MouseEvent) => void;
  readonly onContextMenu: (event: MouseEvent) => void;
  readonly onCommitName: (value: string) => void;
  readonly onCancelEdit: () => void;
}

function indentOf(level: number, isCategory: boolean): number {
  return BASE_INDENT + level * INDENT_PER_LEVEL + (isCategory ? 0 : CHEVRON_SPACE);
}

export function TreeRowView(props: TreeRowViewProps) {
  const { row } = props;
  const style: CSSProperties = { top: props.top, height: ROW_HEIGHT };

  if (row.type === "draft") {
    return (
      <div className="tree-row draft" style={{ ...style, paddingLeft: indentOf(row.level, false) }}>
        <TreeNameInput
          initialValue=""
          label={treeText().newFolderName}
          onCommit={props.onCommitName}
          onCancel={props.onCancelEdit}
        />
      </div>
    );
  }

  return <TreeNodeRow {...props} nodeRow={row} style={style} />;
}

interface TreeNodeRowProps extends TreeRowViewProps {
  readonly nodeRow: Extract<TreeRow, { type: "node" }>;
  readonly style: CSSProperties;
}

function TreeNodeRow(props: TreeNodeRowProps) {
  const { nodeRow, style } = props;
  const text = treeText();
  const node = nodeRow.node;
  const isCategory = node.kind === "category";
  const expandable = node.kind === "category";
  const targetPath = node.kind === "category" ? node.path : node.categoryPath;

  const draggable = useDraggable({ id: nodeRow.key, disabled: props.renaming });
  const droppable = useDroppable({ id: nodeRow.key, data: { targetPath } satisfies DropPayload });

  // 읽지 못하는 노트(설계서 13절). VS Code 탐색기처럼 노트는 경고색과 ⚠, 그 노트가 든 폴더는 점으로 알린다
  const unreadable = useUnreadableStore((state) =>
    node.kind === "note"
      ? state.notes.some((entry) => entry.id === node.id)
      : state.notes.some((entry) => entry.categoryPath === node.path || entry.categoryPath.startsWith(`${node.path}/`)),
  );

  const setRef = (element: HTMLDivElement | null): void => {
    draggable.setNodeRef(element);
    droppable.setNodeRef(element);
  };

  const classes = ["tree-row", isCategory ? "category" : "note"];
  if (props.selected) classes.push("selected");
  if (props.focused) classes.push("focused");
  if (props.dropTarget) classes.push("drop-target");
  if (props.dropLine !== null) classes.push(`drop-${props.dropLine}`);
  if (draggable.isDragging) classes.push("dragging");
  if (unreadable) classes.push("unreadable");
  if (node.kind === "category" && node.introNoteId !== null) classes.push("has-folder-note");

  return (
    <div
      ref={setRef}
      {...draggable.attributes}
      {...draggable.listeners}
      id={props.rowId}
      role="treeitem"
      tabIndex={-1}
      aria-level={nodeRow.level + 1}
      aria-selected={props.selected}
      aria-expanded={expandable ? props.expanded : undefined}
      className={classes.join(" ")}
      style={{ ...style, paddingLeft: indentOf(nodeRow.level, isCategory) }}
      onClick={props.onClick}
      onContextMenu={props.onContextMenu}
    >
      {isCategory && (
        <span className="tree-chevron" aria-hidden>
          {expandable && (props.expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
        </span>
      )}
      {props.renaming ? (
        <TreeNameInput
          initialValue={node.title}
          label={text.newName}
          onCommit={props.onCommitName}
          onCancel={props.onCancelEdit}
        />
      ) : (
        <span className="tree-label" title={node.title}>
          {node.title}
        </span>
      )}
      {unreadable && !props.renaming && node.kind === "note" && (
        <span className="tree-problem" title={text.unreadableNoteHint} aria-label={text.unreadableNote}>
          <TriangleAlert size={12} aria-hidden />
        </span>
      )}
      {unreadable && !props.renaming && node.kind === "category" && (
        <span className="tree-problem-dot" title={text.unreadableInsideHint} aria-label={text.unreadableInside} />
      )}
      {node.aiHidden === true && !props.renaming && (
        <span className="tree-ai-hidden" role="img" title={text.aiHidden} aria-label={text.aiHidden}>
          <AiHiddenIcon />
        </span>
      )}
      {node.kind === "category" && node.introNoteId !== null && (
        <span className="tree-folder-note" title={text.openFolderNote} aria-label={text.openFolderNote}>
          <FileText size={12} aria-hidden />
        </span>
      )}
      {node.kind === "category" && !props.renaming && (
        <span className="tree-count" title={noteCountTitle(node.noteCount)}>
          {node.noteCount}
        </span>
      )}
    </div>
  );
}
