import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { revealLabel } from "../ui/platform.js";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useHistoryDialogs } from "../history/history-store.js";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import type { TreeNode, TreeCategoryNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { pickedPair, selectOnly, selectRange, toggleKey } from "./selection.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import * as actions from "./tree-actions.js";
import { ContextMenu, MENU_SEPARATOR, type ContextMenuEntry } from "../ui/ContextMenu.js";
import { copyReference, labeledId } from "../shell/copy-reference.js";
import {
  buildRows,
  categoryKey,
  containingCategoryPath,
  deepestLevel,
  DRAFT_KEY,
  itemCount,
  itemsToMove,
  keyOf,
  NO_ITEMS,
  outermostItems,
  parentPathOf,
  type TreeKey,
  type TreeRow,
  introNoteOf,
} from "./tree-model.js";
import { BASE_INDENT, CHEVRON_SPACE, INDENT_PER_LEVEL, ROW_HEIGHT, TreeRowView, type DropPayload } from "./TreeRowView.js";
import { TreeFooter } from "./TreeFooter.js";
import { useTreeStore } from "./tree-store.js";
import { registerCommand } from "../shell/commands.js";
import { canDrop, intentAt, type DropIntent } from "./drop-intent.js";
import { useNoteClipboard } from "./note-clipboard.js";
import { useTreeSync } from "./useTreeSync.js";
import "./tree.css";
import { dropNotesAt } from "../editor/note-drop.js";
import { aiHiddenMenuItem } from "./ai-hidden.js";
import { setNotePage, setNotePageView } from "../editor/page-orientation.js";
import { reportError } from "../shell/notice-store.js";
import { useExportStore } from "../export/export-store.js";
import { useKeyboardPreview } from "./keyboard-preview.js";
import { treeText } from "./messages/index.js";
import { sortableChildren, type TreeSort } from "./tree-sort.js";
import { undoLastTreeStep } from "./tree-undo.js";
import { favoriteMenuItem } from "../favorites/favorites-store.js";
import { activeLocale } from "@shared/i18n/index.js";
import { folderReference } from "@shared/vault-model/index.js";

const ROOT_DROP_ID = "tree-root";
/** 끌고 있는 채로 접힌 카테고리 위에 머물면 펼친다. */
const HOVER_EXPAND_MS = 700;
/** 가장 깊은 행에서도 이름이 이만큼은 보이도록 가로 스크롤 폭을 잡는다. */
const MIN_LABEL_WIDTH = 200;

/** 겹친 드롭 영역 중 가장 작은 것(가장 안쪽 행)을 고른다. 트리 전체가 루트 드롭 영역이다. */
const innermostDroppable: CollisionDetection = (args) => {
  const areaOf = (id: string | number): number => {
    const rect = args.droppableRects.get(id);
    return rect === undefined ? Number.POSITIVE_INFINITY : rect.width * rect.height;
  };
  return [...pointerWithin(args)].sort((left, right) => areaOf(left.id) - areaOf(right.id));
};

/** 끌기 표시를 커서 오른쪽 아래에 붙인다. 놓을 자리의 이름을 가리지 않는다. */
const CURSOR_OFFSET = 14;
const followCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  if (activatorEvent === null || draggingNodeRect === null || !("clientX" in activatorEvent)) return transform;
  const pointer = activatorEvent as PointerEvent;
  return {
    ...transform,
    x: transform.x + pointer.clientX - draggingNodeRect.left + CURSOR_OFFSET,
    y: transform.y + pointer.clientY - draggingNodeRect.top + CURSOR_OFFSET,
  };
};

interface MenuState {
  readonly x: number;
  readonly y: number;
  readonly target: TreeNode | null;
}

function rowIdOf(position: number | undefined): string | undefined {
  return position === undefined ? undefined : `tree-row-${position}`;
}

export function CategoryTree() {
  useTreeSync();
  const text = treeText();
  const { root, index, loadError, expanded, selection, editing } = useTreeStore(
    useShallow((state) => ({
      root: state.root,
      index: state.index,
      loadError: state.loadError,
      expanded: state.expanded,
      selection: state.selection,
      editing: state.editing,
    })),
  );
  const store = useTreeStore.getState;

  const rows = useMemo(() => (root === null ? [] : buildRows(root, expanded, editing)), [root, expanded, editing]);
  const rowIndexByKey = useMemo(() => new Map(rows.map((row, position) => [row.key, position])), [rows]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [draggedKey, setDraggedKey] = useState<TreeKey | null>(null);
  /** 놓을 자리: 폴더 안(into) 또는 줄 사이(between, 순서 바꾸기) */
  const [dropIntent, setDropIntent] = useState<DropIntent | null>(null);
  const dropPath = dropIntent?.kind === "into" ? dropIntent.targetPath : null;
  const [dragged, setDragged] = useState(NO_ITEMS);
  const hoverExpandTimer = useRef<number | undefined>(undefined);

  const rootDroppable = useDroppable({ id: ROOT_DROP_ID, data: { targetPath: "" } satisfies DropPayload });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const focusNode = selection.focus === null ? null : (index.get(selection.focus) ?? null);

  /** 지금 고른 항목이 든 카테고리. 새로 만들 자리다. */
  const creationParent = useCallback(
    (parentPath?: string): string => {
      const current = store();
      const focus = current.selection.focus === null ? undefined : current.index.get(current.selection.focus);
      return parentPath ?? (focus === undefined ? "" : containingCategoryPath(focus));
    },
    [store],
  );

  /** 새 노트는 바로 만들어 열고 편집기 제목 칸에서 이름을 받는다. */
  const startCreateNote = useCallback((parentPath?: string) => void actions.createNote(creationParent(parentPath)), [creationParent]);

  const startCreateCategory = (parentPath?: string): void => {
    const parent = creationParent(parentPath);
    if (parent !== "") store().reveal(parent);
    store().beginEdit({ kind: "createCategory", parentPath: parent });
  };

  const startRename = (node: TreeNode): void => {
    store().beginEdit({ kind: "rename", key: keyOf(node) });
  };

  /** 복사할 노트: 고른 것 중 노트들. 고른 게 없으면 그 노트 하나 */
  const selectedNotes = (fallback: TreeNode | null): readonly TreeNoteNode[] => {
    const picked = [...selection.keys].map((key) => index.get(key)).filter((node): node is TreeNoteNode => node?.kind === "note");
    if (picked.length > 0) return picked;
    return fallback?.kind === "note" ? [fallback] : [];
  };

  /** 붙일 폴더: 폴더면 그 안, 노트면 그 노트의 폴더, 없으면 맨 위 */
  const pasteTarget = (target: TreeNode | null): string => (target === null ? "" : target.kind === "category" ? target.path : target.categoryPath);

  // 명령 팔레트에서도 부를 수 있게 트리 명령을 등록한다. 렌더마다 바뀌는 함수는 ref 로 최신 것을 쓴다
  const latest = useRef({ startCreateCategory, startRename, focusNode, selection, index, selectedNotes, pasteTarget });
  latest.current = { startCreateCategory, startRename, focusNode, selection, index, selectedNotes, pasteTarget };
  useEffect(() => {
    const unregister = [
      registerCommand({ id: "note.new", title: text.newNote, shortcut: "Ctrl+N", run: () => startCreateNote() }),
      registerCommand({ id: "category.new", title: text.newFolder, run: () => latest.current.startCreateCategory() }),
      registerCommand({
        id: "folder.addNote",
        title: text.addFolderNoteCommand,
        available: () => latest.current.focusNode?.kind === "category" && latest.current.focusNode.path !== "" && latest.current.focusNode.introNoteId === null,
        run: () => {
          const node = latest.current.focusNode;
          if (node?.kind === "category") void actions.addFolderNote(node);
        },
      }),
      registerCommand({
        id: "folder.removeNote",
        title: text.removeFolderNoteCommand,
        available: () => latest.current.focusNode?.kind === "category" && latest.current.focusNode.introNoteId !== null,
        run: () => {
          const node = latest.current.focusNode;
          if (node?.kind === "category") void actions.removeFolderNote(node);
        },
      }),
      registerCommand({
        id: "note.copy",
        title: text.copyNotesCommand,
        shortcut: "Ctrl+C",
        handledElsewhere: true,
        available: () => latest.current.selectedNotes(latest.current.focusNode).length > 0,
        run: () => actions.copyNotes(latest.current.selectedNotes(latest.current.focusNode)),
      }),
      registerCommand({
        id: "note.paste",
        title: text.pasteNotesCommand,
        shortcut: "Ctrl+V",
        handledElsewhere: true,
        available: () => useNoteClipboard.getState().notes.length > 0,
        run: () => void actions.pasteNotes(latest.current.pasteTarget(latest.current.focusNode)),
      }),
      registerCommand({
        id: "tree.rename",
        title: text.renameCommand,
        shortcut: "F2",
        handledElsewhere: true,
        available: () => latest.current.focusNode !== null,
        run: () => {
          const node = latest.current.focusNode;
          if (node !== null) latest.current.startRename(node);
        },
      }),
      registerCommand({
        id: "tree.trash",
        title: text.trashCommand,
        shortcut: "Delete",
        handledElsewhere: true,
        available: () => latest.current.selection.keys.size > 0,
        run: () => {
          const { index: current, selection: selected } = latest.current;
          void actions.trashItems(outermostItems(current, selected.keys));
        },
      }),
    ];
    return () => {
      for (const stop of unregister) stop();
    };
  }, [startCreateNote, text]);

  // 초점이 화면 밖이면 스크롤한다. 키보드 이동과 브레드크럼에서 온 이동 모두 여기로 온다.
  useEffect(() => {
    if (selection.focus === null) return;
    const position = rowIndexByKey.get(selection.focus);
    if (position !== undefined) virtualizer.scrollToIndex(position, { align: "auto" });
  }, [selection.focus, rowIndexByKey, virtualizer]);

  // 새 폴더 이름 칸이 화면 밖(폴더의 마지막 줄)이면 그 줄까지 내린다. 가상 목록이라 줄이 보여야 칸이 그려지고 초점을 받는다
  const draftPosition = rowIndexByKey.get(DRAFT_KEY);
  useEffect(() => {
    if (draftPosition !== undefined) virtualizer.scrollToIndex(draftPosition, { align: "auto" });
  }, [draftPosition, virtualizer]);

  /** 지금 보이는 순서의 항목 키(접힌 폴더 안은 빠진다). Shift 범위에 쓴다 */
  const visibleKeys = (): TreeKey[] => rows.filter((row) => row.type === "node").map((row) => row.key);

  const preview = useKeyboardPreview(actions.openNote);

  /** 방향키로 옮긴다. Shift 를 누르고 있으면 시작점부터 범위로 고른다. 노트 하나로 옮기면 잠시 뒤 본문에 보인다 */
  const focusRow = (row: TreeRow | undefined, extend = false): void => {
    if (row === undefined || row.type !== "node") return;
    store().setSelection(extend ? selectRange(selection, visibleKeys(), row.key) : selectOnly(row.key));
    preview.schedule(!extend && row.node.kind === "note" ? row.node : null);
  };

  const onRowClick = (row: TreeRow, event: MouseEvent): void => {
    if (row.type !== "node") return;
    preview.cancel();
    treeRef.current?.focus();
    // Shift+클릭: 시작점부터 여기까지(Ctrl 도 누르면 더한다). 노트를 열지 않는다
    if (event.shiftKey) {
      store().setSelection(selectRange(selection, visibleKeys(), row.key, event.ctrlKey || event.metaKey));
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      store().setSelection(toggleKey(selection, row.key));
      return;
    }
    store().setSelection(selectOnly(row.key));
    if (row.node.kind === "note") {
      actions.openNote(row.node);
      return;
    }
    // 폴더 줄은 펼치고 접기만 한다. 폴더 노트는 줄 끝 아이콘으로 연다
    const intro = introNoteOf(row.node);
    const onFolderNote = (event.target as HTMLElement).closest(".tree-folder-note") !== null;
    if (intro === null || !onFolderNote) {
      store().toggleExpanded(row.node.path);
      return;
    }
    openFolderNote(row.node, intro);
  };

  const openFolderNote = (folder: TreeCategoryNode, intro: TreeNoteNode): void => {
    store().setExpanded(folder.path, true);
    actions.openNote(intro);
  };

  const openMenu = (event: MouseEvent, target: TreeNode | null): void => {
    event.preventDefault();
    event.stopPropagation();
    // 왼쪽 클릭처럼 트리에 초점을 둔다. 메뉴가 닫히면 여기로 돌아와 Ctrl+C·Ctrl+V 가 이어진다
    treeRef.current?.focus();
    if (target !== null && !selection.keys.has(keyOf(target))) store().setSelection(selectOnly(keyOf(target)));
    setMenu({ x: event.clientX, y: event.clientY, target });
  };

  /** 분할로 열기: 노트 하나면 반대쪽 칸에, 노트를 꼭 둘 골랐으면 고른 차례로 나란히. 폴더가 섞이면 없다 */
  const splitMenuItems = (target: TreeNoteNode): readonly ContextMenuEntry[] => {
    if (!selection.keys.has(keyOf(target)) || selection.keys.size === 1) {
      const current = useWorkspaceStore.getState().openNoteId === target.id;
      return [
        { label: text.openToRight, disabled: current, run: () => actions.openNoteBeside(target, "right") },
        { label: text.openBelow, disabled: current, run: () => actions.openNoteBeside(target, "below") },
      ];
    }
    const pair = pickedPair(selection);
    const first = pair === null ? undefined : index.get(pair[0]);
    const second = pair === null ? undefined : index.get(pair[1]);
    if (first?.kind !== "note" || second?.kind !== "note") return [];
    return [
      { label: text.openSideBySide, run: () => actions.openNotePair(first, second, "right") },
      { label: text.openTopAndBottom, run: () => actions.openNotePair(first, second, "below") },
    ];
  };

  /** 묶음: 열기·만들기 | 복사 | 설정(즐겨찾기·정렬·숨기기·페이지) | 기록·파일 | 이름·삭제. 지금 못 쓰는 항목은 없애지 않고 흐린다 */
  const menuItems = (target: TreeNode | null): readonly ContextMenuEntry[] => {
    const copiedCount = useNoteClipboard.getState().notes.length;
    const paste: ContextMenuEntry = {
      label: text.pasteNotesMenu(copiedCount),
      shortcut: "Ctrl+V",
      disabled: copiedCount === 0,
      run: () => void actions.pasteNotes(pasteTarget(target)),
    };
    if (target === null) return [...createMenuItems(""), MENU_SEPARATOR, paste, MENU_SEPARATOR, ...(root === null ? [] : [sortMenuItem(root)])];

    const targetKeys = selection.keys.has(keyOf(target)) ? [...selection.keys] : [keyOf(target)];
    const picked = outermostItems(index, targetKeys);
    const single = targetKeys.length === 1;
    const exportItem: ContextMenuEntry = { label: text.exportMenu, run: () => useExportStore.getState().open(targetKeys) };
    const nameItems: readonly ContextMenuEntry[] = [
      MENU_SEPARATOR,
      { label: text.rename, shortcut: "F2", run: () => startRename(target) },
      { label: text.trashMenu(itemCount(picked)), shortcut: "Delete", run: () => void actions.trashItems(picked) },
    ];

    if (target.kind === "category") {
      const intro = single ? introNoteOf(target) : null;
      const items: ContextMenuEntry[] = [
        ...(intro === null ? [] : ([{ label: text.openFolderNote, run: () => openFolderNote(target, intro) }, MENU_SEPARATOR] as const)),
        ...createMenuItems(target.path),
        target.introNoteId === null
          ? { label: text.addFolderNote, run: () => void actions.addFolderNote(target) }
          : { label: text.removeFolderNote, run: () => void actions.removeFolderNote(target) },
        MENU_SEPARATOR,
        paste,
      ];
      if (single) items.push({ label: text.copyPath, run: () => copyReference(folderReference(target.path, activeLocale())) });
      if (single && target.introNoteId !== null) {
        const introNoteId = target.introNoteId;
        items.push({ label: text.copyNoteId, run: () => copyReference(labeledId(target.title, introNoteId)) });
      }
      items.push(MENU_SEPARATOR, sortMenuItem(target), aiHiddenMenuItem(index, picked), MENU_SEPARATOR, exportItem);
      if (single) items.push({ label: revealLabel(), run: () => actions.revealInFileManager(target.path, null) });
      return [...items, ...nameItems];
    }

    const notes = selectedNotes(target);
    const items: ContextMenuEntry[] = [
      ...splitMenuItems(target),
      MENU_SEPARATOR,
      { label: text.copyNotesMenu(notes.length), shortcut: "Ctrl+C", run: () => actions.copyNotes(notes) },
      paste,
    ];
    if (single) items.push({ label: text.copyId, run: () => copyReference(labeledId(target.title, target.id)) });
    items.push(MENU_SEPARATOR, favoriteMenuItem(notes), aiHiddenMenuItem(index, picked));
    if (single) {
      // 페이지 묶음: PDF 로 낼 때의 모양
      const landscape = target.page === "landscape";
      items.push(MENU_SEPARATOR, {
        label: landscape ? text.toPortraitPage : text.toLandscapePage,
        run: () => void setNotePage(target, landscape ? "portrait" : "landscape").catch((cause: unknown) => reportError(text.pageChangeFailed, cause)),
      });
      const pageView = target.pageView === true;
      items.push({
        label: pageView ? text.hidePageView : text.showPageView,
        run: () => void setNotePageView(target, !pageView).catch((cause: unknown) => reportError(text.pageViewChangeFailed, cause)),
      });
    }
    items.push(MENU_SEPARATOR);
    if (single) items.push({ label: text.versionHistory, run: () => useHistoryDialogs.getState().showVersions(target.id) });
    items.push(exportItem);
    if (single) items.push({ label: revealLabel(), run: () => actions.revealInFileManager(target.categoryPath, target.fileName) });
    return [...items, ...nameItems];
  };

  const createMenuItems = (parentPath: string): readonly ContextMenuEntry[] => [
    { label: text.newNote, shortcut: "Ctrl+N", run: () => startCreateNote(parentPath) },
    { label: text.newFolder, run: () => startCreateCategory(parentPath) },
  ];

  /** 그 폴더 바로 아래 항목을 한 번 줄 세운다. 줄 세울 것이 둘이 안 되면 흐린다 */
  const sortMenuItem = (category: TreeCategoryNode): ContextMenuEntry => {
    const sortBy = (sort: TreeSort) => () => void actions.sortCategory(category.path, sort);
    return {
      label: text.sortMenu,
      disabled: sortableChildren(category).length < 2,
      submenu: [
        { label: text.sortTitleAscending, run: sortBy({ key: "title", direction: "ascending" }) },
        { label: text.sortTitleDescending, run: sortBy({ key: "title", direction: "descending" }) },
        MENU_SEPARATOR,
        { label: text.sortUpdatedNewest, run: sortBy({ key: "updated", direction: "descending" }) },
        { label: text.sortUpdatedOldest, run: sortBy({ key: "updated", direction: "ascending" }) },
        MENU_SEPARATOR,
        { label: text.sortCreatedNewest, run: sortBy({ key: "created", direction: "descending" }) },
        { label: text.sortCreatedOldest, run: sortBy({ key: "created", direction: "ascending" }) },
      ],
    };
  };

  /** 입력 칸이 사라지면 포커스가 body 로 빠진다. 키보드 조작이 이어지도록 트리로 되돌린다. */
  const finishEdit = (): void => {
    store().endEdit();
    treeRef.current?.focus();
  };

  const commitName = (row: TreeRow, value: string): void => {
    const current = editing;
    finishEdit();
    if (current === null) return;
    if (current.kind === "createCategory") void actions.createCategory(current.parentPath, value);
    else if (row.type === "node" && value !== row.node.title) {
      if (row.node.kind === "note") void actions.renameNote(row.node, value, { undoable: true });
      else void actions.renameCategory(row.node, value, { undoable: true });
    }
  };

  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (editing !== null) return;
    // 트리에 초점이 있을 때 Ctrl+C·Ctrl+V 는 노트 복사·붙여넣기(키 자리로 받는다)
    // Ctrl+Z: 트리에서 한 마지막 작업을 되돌린다(탐색기처럼)
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === "KeyZ") {
      if (undoLastTreeStep()) event.preventDefault();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (event.code === "KeyC" || event.code === "KeyV")) {
      event.preventDefault();
      if (event.code === "KeyC") actions.copyNotes(selectedNotes(focusNode));
      else void actions.pasteNotes(pasteTarget(focusNode));
      return;
    }
    // Alt·Ctrl 이 붙은 다른 키는 앱 명령(Alt+← 뒤로 등)이다. 트리 이동으로 가져가지 않는다
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const position = selection.focus === null ? -1 : (rowIndexByKey.get(selection.focus) ?? -1);
    const current = rows[position];

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusRow(rows[position + 1], event.shiftKey);
        return;
      case "ArrowUp":
        event.preventDefault();
        focusRow(rows[Math.max(0, position - 1)], event.shiftKey);
        return;
      case "ArrowRight": {
        if (current?.type !== "node" || current.node.kind !== "category") return;
        event.preventDefault();
        if (!expanded.has(current.node.path)) {
          store().setExpanded(current.node.path, true);
          return;
        }
        const next = rows[position + 1];
        if (next !== undefined && next.level === current.level + 1) focusRow(next);
        return;
      }
      case "ArrowLeft": {
        if (current?.type !== "node") return;
        event.preventDefault();
        if (current.node.kind === "category" && expanded.has(current.node.path)) {
          store().setExpanded(current.node.path, false);
          return;
        }
        const parentPath = current.node.kind === "category" ? parentPathOf(current.node.path) : current.node.categoryPath;
        const parentPosition = rowIndexByKey.get(categoryKey(parentPath));
        if (parentPath !== "" && parentPosition !== undefined) focusRow(rows[parentPosition]);
        return;
      }
      case "Enter":
        if (current?.type !== "node") return;
        event.preventDefault();
        preview.cancel();
        if (current.node.kind === "category") store().toggleExpanded(current.node.path);
        else actions.openNote(current.node);
        return;
      case "F2":
        if (focusNode === null) return;
        event.preventDefault();
        startRename(focusNode);
        return;
      case "Delete": {
        const trashed = outermostItems(index, selection.keys);
        if (itemCount(trashed) === 0) return;
        event.preventDefault();
        void actions.trashItems(trashed);
        return;
      }
    }
  };

  const clearHoverExpand = (): void => {
    window.clearTimeout(hoverExpandTimer.current);
    hoverExpandTimer.current = undefined;
  };

  const onDragStart = (event: DragStartEvent): void => {
    const key = String(event.active.id);
    setMenu(null);
    setDraggedKey(key);
    setDragged(outermostItems(index, selection.keys.has(key) ? selection.keys : [key]));
  };

  /** 마우스가 놓인 줄과 그 줄 안의 높이로 놓을 자리를 정한다 */
  const updateIntent = (event: DragMoveEvent | DragOverEvent): void => {
    const start = event.activatorEvent as PointerEvent | null;
    const over = event.over;
    if (start === null || over === null || draggedKey === null) {
      setDropIntent(null);
      return;
    }
    let next: DropIntent | null;
    if (over.id === ROOT_DROP_ID) {
      next = { kind: "into", targetPath: "" };
    } else {
      const node = index.get(String(over.id));
      if (node === undefined) {
        setDropIntent(null);
        return;
      }
      const pointerY = start.clientY + event.delta.y;
      const ratio = over.rect.height === 0 ? 0.5 : (pointerY - over.rect.top) / over.rect.height;
      next = intentAt(node, ratio, node.kind === "category" && expanded.has(node.path));
    }
    if (next.kind === "into") {
      // 폴더 안으로: 지금 있는 곳 그대로면 옮길 것이 없다
      if (itemCount(itemsToMove(index, selection.keys, draggedKey, next.targetPath)) === 0) next = null;
    } else if (!canDrop(dragged, next)) next = null;
    setDropIntent((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));

    // 접힌 폴더 위에 머물면 펼친다
    const overNode = index.get(String(over.id));
    if (next?.kind === "into" && overNode?.kind === "category" && !expanded.has(overNode.path)) {
      if (hoverExpandTimer.current === undefined) {
        const path = overNode.path;
        hoverExpandTimer.current = window.setTimeout(() => {
          hoverExpandTimer.current = undefined;
          store().setExpanded(path, true);
        }, HOVER_EXPAND_MS);
      }
    } else clearHoverExpand();
  };

  const onDragOver = (event: DragOverEvent): void => {
    clearHoverExpand();
    updateIntent(event);
  };

  const finishDrag = (): void => {
    clearHoverExpand();
    setDraggedKey(null);
    setDropIntent(null);
    setDragged(NO_ITEMS);
  };

  const onDragEnd = (event: DragEndEvent): void => {
    const payload = event.over?.data.current as DropPayload | undefined;
    const draggedNotes = dragged.notes;
    const draggedItems = dragged;
    const intent = dropIntent;
    finishDrag();
    if (intent?.kind === "between") {
      const anchor = index.get(intent.anchorKey);
      if (anchor !== undefined) void actions.placeItems(draggedItems, intent.parentPath, anchor, intent.side);
      return;
    }
    if (payload === undefined) {
      // 트리 밖, 편집기 본문에 놓으면 노트 링크가 된다
      const start = event.activatorEvent as PointerEvent | null;
      if (start !== null && draggedNotes.length > 0 && dragged.categories.length === 0) {
        dropNotesAt(
          draggedNotes.map((note) => note.id),
          { x: start.clientX + event.delta.x, y: start.clientY + event.delta.y },
        );
      }
      return;
    }
    if (intent === null) return;
    const items = itemsToMove(index, selection.keys, String(event.active.id), intent.targetPath);
    void actions.moveItems(items, intent.targetPath);
  };

  const draggedCount = itemCount(dragged);
  const draggedTitle = draggedKey === null ? "" : (index.get(draggedKey)?.title ?? "");
  const draggedLabel = dragged.categories.length === 0 ? text.noteCount(draggedCount) : text.itemCount(draggedCount);
  const contentWidth = `max(100%, ${BASE_INDENT + deepestLevel(rows) * INDENT_PER_LEVEL + CHEVRON_SPACE + MIN_LABEL_WIDTH}px)`;

  const setScrollRef = (element: HTMLDivElement | null): void => {
    scrollRef.current = element;
    rootDroppable.setNodeRef(element);
  };

  return (
    <nav className="tree-panel" aria-label={text.panelLabel} aria-busy={root === null && loadError === null}>
      <DndContext
        sensors={sensors}
        collisionDetection={innermostDroppable}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragMove={updateIntent}
        onDragEnd={onDragEnd}
        onDragCancel={finishDrag}
      >
        <div
          ref={setScrollRef}
          className={dropPath === "" ? "tree-scroll drop-target" : "tree-scroll"}
          onContextMenu={(event) => openMenu(event, null)}
          // 줄 아래 빈 곳을 눌러도 트리에 초점을 둔다(탐색기처럼). 트리 Ctrl+Z·Ctrl+V 가 이어진다
          onClick={(event) => {
            if (!treeRef.current?.contains(event.target as Node)) treeRef.current?.focus({ preventScroll: true });
          }}
        >
          {loadError !== null && <p className="tree-message error">{text.loadFailed(loadError)}</p>}
          {root !== null && rows.length === 0 && (
            <p className="tree-message">{text.empty}</p>
          )}
          <div
            ref={treeRef}
            role="tree"
            aria-label={text.treeLabel}
            aria-multiselectable
            aria-activedescendant={selection.focus === null ? undefined : rowIdOf(rowIndexByKey.get(selection.focus))}
            tabIndex={0}
            className="tree"
            style={{ height: virtualizer.getTotalSize(), width: contentWidth }}
            onKeyDown={onTreeKeyDown}
            // 본문을 누르는 등 트리를 떠나면 기다리던 노트를 열지 않는다
            onBlur={preview.cancel}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index];
              if (row === undefined) return null;
              const category = row.type === "node" && row.node.kind === "category" ? row.node : null;
              return (
                <TreeRowView
                  key={row.key}
                  row={row}
                  rowId={rowIdOf(item.index) ?? ""}
                  top={item.start}
                  expanded={category !== null && expanded.has(category.path)}
                  selected={selection.keys.has(row.key)}
                  focused={selection.focus === row.key}
                  dropTarget={category !== null && dropPath !== null && dropPath !== "" && category.path === dropPath}
                  dropLine={dropIntent?.kind === "between" && dropIntent.anchorKey === row.key ? dropIntent.side : null}
                  renaming={editing?.kind === "rename" && editing.key === row.key}
                  onClick={(event) => onRowClick(row, event)}
                  onContextMenu={(event) => openMenu(event, row.type === "node" ? row.node : null)}
                  onCommitName={(value) => commitName(row, value)}
                  onCancelEdit={finishEdit}
                />
              );
            })}
          </div>
        </div>
        <DragOverlay dropAnimation={null} modifiers={[followCursor]}>
          {draggedKey !== null && (
            <div className="tree-drag-chip">{draggedCount > 1 ? draggedLabel : draggedTitle}</div>
          )}
        </DragOverlay>
      </DndContext>

      <TreeFooter onCreateNote={() => startCreateNote()} onCreateFolder={() => startCreateCategory()} />

      {menu !== null && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.target)} onClose={() => setMenu(null)} />
      )}
    </nav>
  );
}
