import { ChevronDown, Circle, Diamond, Droplets, Focus, Grid3x3, Group, Hash, Highlighter, Image, Layers, Minus, MoveUpRight, PenLine, Square, Type, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { imageEditorText } from "./messages/index.js";
import type { ObjectItem, ObjectKind } from "./object-list.js";

const ICONS: Readonly<Record<ObjectKind, LucideIcon>> = {
  rect: Square,
  ellipse: Circle,
  diamond: Diamond,
  arrow: MoveUpRight,
  line: Minus,
  pen: PenLine,
  highlight: Highlighter,
  text: Type,
  counter: Hash,
  mosaic: Grid3x3,
  blur: Droplets,
  spotlight: Focus,
  picture: Image,
  group: Group,
};

/** 편집기를 다시 열어도 펼침 상태를 잇는다 */
let objectsShown = false;

export interface ObjectListProps {
  readonly items: readonly ObjectItem[];
  readonly picked: ReadonlySet<string>;
  readonly onPick: (item: ObjectItem, additive: boolean) => void;
  readonly onMove: (draggedId: string, anchorId: string, side: "front" | "back") => void;
}

/** 개체 목록(PPT 선택 창). 맨 위가 맨 앞이다. 누르면 고르고, 끌어 놓으면 그리는 순서가 바뀐다. 묶음은 한 줄로 함께 움직인다 */
export function ObjectList({ items, picked, onPick, onMove }: ObjectListProps) {
  const text = imageEditorText();
  const [shown, setShown] = useState(objectsShown);
  const [dragged, setDragged] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ readonly id: string; readonly side: "front" | "back" } | null>(null);
  const finishDrag = (): void => {
    setDragged(null);
    setDrop(null);
  };
  return (
    <section className="image-panel-objects">
      <button
        type="button"
        className="image-panel-keys-toggle"
        aria-expanded={shown}
        onClick={() => {
          objectsShown = !shown;
          setShown(!shown);
        }}
      >
        <Layers size={13} aria-hidden />
        {text.objects}
        <ChevronDown size={13} aria-hidden className="chevron" />
      </button>
      {shown && (
        <ul className="image-object-list" role="listbox" aria-label={text.objects} aria-multiselectable>
          {items.map((item) => {
            const Icon = ICONS[item.kind];
            const name = item.kind === "group" ? text.objectGroup(item.parts) : (item.text ?? (item.kind === "picture" ? text.pictureObject : text.toolName(item.kind)));
            const selected = item.memberIds.some((id) => picked.has(id));
            return (
              <li
                key={item.id}
                role="option"
                aria-selected={selected}
                draggable
                data-drop={drop !== null && drop.id === item.id && dragged !== item.id ? drop.side : undefined}
                data-dragging={dragged === item.id ? true : undefined}
                onClick={(event) => onPick(item, event.ctrlKey || event.metaKey || event.shiftKey)}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", item.id);
                  setDragged(item.id);
                }}
                onDragOver={(event) => {
                  if (dragged === null) return;
                  event.preventDefault();
                  const box = event.currentTarget.getBoundingClientRect();
                  setDrop({ id: item.id, side: event.clientY < box.top + box.height / 2 ? "front" : "back" });
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragged !== null && drop !== null && drop.id !== dragged) onMove(dragged, drop.id, drop.side);
                  finishDrag();
                }}
                onDragEnd={finishDrag}
              >
                <Icon size={14} aria-hidden />
                {item.color !== null && <span className="image-object-swatch" style={{ background: item.color }} aria-hidden />}
                <span className="image-object-name">{name}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
