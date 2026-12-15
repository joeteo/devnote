import { DndContext, PointerSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragMoveEvent } from "@dnd-kit/core";
import { ChevronDown, ChevronRight, Star } from "lucide-react";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { registerCommand } from "../shell/commands.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import * as treeActions from "../tree/tree-actions.js";
import { EMPTY_SELECTION, pruneSelection, selectOnly, selectRange, toggleKey, type TreeSelection } from "../tree/selection.js";
import { categoryTrail } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { ContextMenu, type ContextMenuItem } from "../ui/ContextMenu.js";
import { favoritableNote, visibleFavorites, type DropPlace } from "./favorites-model.js";
import { loadFavoritesOpen, moveFavorites, removeAllFavorites, saveFavoritesOpen, toggleFavorites, useFavoritesStore } from "./favorites-store.js";
import { favoritesText } from "./messages/index.js";
import "./favorites.css";

interface DropLine {
  readonly id: string;
  readonly place: DropPlace;
}

/** 왼쪽 패널 위 즐겨찾기 칸. 보일 노트가 없으면 그리지 않는다(설계서 8.4절) */
export function FavoritesSection() {
  const text = favoritesText();
  const ids = useFavoritesStore((state) => state.ids);
  const index = useTreeStore((state) => state.index);
  const openNoteId = useWorkspaceStore((state) => state.openNoteId);
  const [open, setOpen] = useState(loadFavoritesOpen);
  const [menu, setMenu] = useState<{ readonly x: number; readonly y: number; readonly items: readonly ContextMenuItem[] } | null>(null);
  // 고르기는 트리와 같다: Ctrl+클릭은 하나씩, Shift+클릭은 범위. 키는 노트 ID
  const [chosen, setChosen] = useState<TreeSelection>(EMPTY_SELECTION);
  const [dropLine, setDropLine] = useState<DropLine | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const notes = useMemo(() => visibleFavorites(ids, index), [ids, index]);
  const selection = useMemo(() => pruneSelection(chosen, (id) => notes.some((note) => note.id === id)), [chosen, notes]);

  useEffect(() => {
    void useFavoritesStore.getState().load();
  }, []);

  const openNote = favoritableNote(index, openNoteId);
  const openIsFavorite = openNote !== null && ids.includes(openNote.id);
  useEffect(
    () =>
      registerCommand({
        id: "favorites.toggleOpenNote",
        title: openIsFavorite ? favoritesText().removeOpenNoteCommand : favoritesText().addOpenNoteCommand,
        available: () => openNote !== null,
        run: () => {
          if (openNote !== null) void toggleFavorites([openNote]);
        },
      }),
    [openNote, openIsFavorite],
  );

  if (notes.length === 0) return null;

  const toggleOpen = (): void => {
    saveFavoritesOpen(!open);
    setOpen(!open);
  };

  /** 고른 노트(목록 순서). 누른 줄이 고른 것 밖이면 그 줄만 */
  const targetsOf = (note: TreeNoteNode): readonly TreeNoteNode[] =>
    selection.keys.has(note.id) ? notes.filter((shown) => selection.keys.has(shown.id)) : [note];

  const onRowClick = (event: MouseEvent, note: TreeNoteNode): void => {
    const additive = event.ctrlKey || event.metaKey;
    if (event.shiftKey) {
      setChosen(selectRange(selection, notes.map((shown) => shown.id), note.id, additive));
      return;
    }
    if (additive) {
      setChosen(toggleKey(selection, note.id));
      return;
    }
    setChosen(selectOnly(note.id));
    treeActions.openNote(note);
  };

  const onRowMenu = (event: MouseEvent, note: TreeNoteNode): void => {
    event.preventDefault();
    if (!selection.keys.has(note.id)) setChosen(selectOnly(note.id));
    const targets = targetsOf(note);
    const items: ContextMenuItem[] = [{ label: text.removeFavorites(targets.length), run: () => void toggleFavorites(targets) }];
    if (targets.length === 1) items.push({ label: text.revealInTree, run: () => treeActions.revealNote(note) });
    setMenu({ x: event.clientX, y: event.clientY, items });
  };

  const onHeaderMenu = (event: MouseEvent): void => {
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY, items: [{ label: text.removeAll, run: () => void removeAllFavorites(notes.length) }] });
  };

  const pathOf = (note: TreeNoteNode): string => [...categoryTrail(index, note.categoryPath).map((category) => category.title), note.title].join(" / ");

  const onDragMove = (event: DragMoveEvent): void => {
    const over = event.over;
    const pointer = event.activatorEvent;
    if (over === null || over.id === event.active.id || !(pointer instanceof PointerEvent)) {
      setDropLine(null);
      return;
    }
    const y = pointer.clientY + event.delta.y;
    setDropLine({ id: String(over.id), place: y < over.rect.top + over.rect.height / 2 ? "before" : "after" });
  };

  const onDragEnd = (dragged: string): void => {
    const note = notes.find((shown) => shown.id === dragged);
    if (dropLine !== null && note !== undefined) void moveFavorites(targetsOf(note).map((moved) => moved.id), dropLine.id, dropLine.place);
    setDropLine(null);
  };

  return (
    <section className="favorites">
      <button type="button" className="favorites-header" aria-expanded={open} onClick={toggleOpen} onContextMenu={onHeaderMenu}>
        {open ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
        <span className="favorites-title">{text.sectionTitle}</span>
        <Star size={12} aria-hidden />
      </button>
      {open && (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragMove={onDragMove}
          onDragEnd={(event) => onDragEnd(String(event.active.id))}
          onDragCancel={() => setDropLine(null)}
        >
          <div className="favorites-list" role="list" aria-label={text.listLabel}>
            {notes.map((note) => (
              <FavoriteRow
                key={note.id}
                note={note}
                path={pathOf(note)}
                active={note.id === openNoteId}
                selected={selection.keys.size > 1 && selection.keys.has(note.id)}
                dropLine={dropLine?.id === note.id ? dropLine.place : null}
                onClick={(event) => onRowClick(event, note)}
                onContextMenu={(event) => onRowMenu(event, note)}
              />
            ))}
          </div>
        </DndContext>
      )}
      {menu !== null && (
        <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />
      )}
    </section>
  );
}

interface FavoriteRowProps {
  readonly note: TreeNoteNode;
  readonly path: string;
  readonly active: boolean;
  /** 여러 줄을 골랐을 때 고른 줄 */
  readonly selected: boolean;
  readonly dropLine: DropPlace | null;
  readonly onClick: (event: MouseEvent) => void;
  readonly onContextMenu: (event: MouseEvent) => void;
}

function FavoriteRow({ note, path, active, selected, dropLine, onClick, onContextMenu }: FavoriteRowProps) {
  const draggable = useDraggable({ id: note.id });
  const droppable = useDroppable({ id: note.id });
  const classes = ["favorite-row"];
  if (active) classes.push("active");
  if (selected) classes.push("selected");
  if (draggable.isDragging) classes.push("dragging");
  if (dropLine !== null) classes.push(`drop-${dropLine}`);

  return (
    <div role="listitem" ref={droppable.setNodeRef}>
      <button
        type="button"
        ref={draggable.setNodeRef}
        {...draggable.attributes}
        {...draggable.listeners}
        className={classes.join(" ")}
        title={path}
        aria-current={active ? "page" : undefined}
        aria-pressed={selected}
        onClick={onClick}
        onContextMenu={onContextMenu}
      >
        <span className="favorite-label">{note.title}</span>
      </button>
    </div>
  );
}
