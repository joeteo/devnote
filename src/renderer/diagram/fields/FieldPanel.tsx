import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { diagramEditorText } from "../messages/index.js";
import type { DiagramField } from "./field-document.js";

/**
 * 고른 패킷·레지스터 필드를 고치는 창(설계서 9.5절). 그림 오른쪽 위에 붙는다.
 * 이름·크기는 Enter 나 칸을 떠날 때 넣는다. 범위 번호는 앱이 다시 매긴다.
 */

export interface FieldPanelProps {
  readonly field: DiagramField;
  /** 레지스터: 크기를 비트 수라 부르고 예약 비트를 둔다 */
  readonly register: boolean;
  readonly canMoveEarlier: boolean;
  readonly canMoveLater: boolean;
  readonly onRename: (name: string) => void;
  readonly onResize: (size: number) => void;
  readonly onReserved: (reserved: boolean) => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onInsertAfter: () => void;
  readonly onRemove: () => void;
}

export function FieldPanel(props: FieldPanelProps) {
  const { field, register } = props;
  const text = diagramEditorText();
  const [name, setName] = useState(field.name);
  const [size, setSize] = useState(String(field.size));

  const commitName = (): void => {
    if (name.trim() !== field.name) props.onRename(name);
  };
  const commitSize = (): void => {
    const value = Number(size);
    if (Number.isInteger(value) && value >= 1 && value !== field.size) props.onResize(value);
    else setSize(String(field.size));
  };
  const onFieldKey = (event: ReactKeyboardEvent<HTMLInputElement>, commit: () => void, reset: () => void): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      reset();
      event.currentTarget.blur();
    }
  };

  return (
    <div className="diagram-field-panel" role="group" aria-label={text.field} onMouseDown={(event) => event.stopPropagation()}>
      <label className="diagram-field-row">
        <span>{text.fieldName}</span>
        <input
          type="text"
          value={name}
          disabled={field.reserved}
          spellCheck={false}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => onFieldKey(event, commitName, () => setName(field.name))}
        />
      </label>
      <label className="diagram-field-row">
        <span>{register ? text.fieldBits : text.fieldSize}</span>
        <input
          type="number"
          min={1}
          step={1}
          value={size}
          onChange={(event) => setSize(event.target.value)}
          onBlur={commitSize}
          onKeyDown={(event) => onFieldKey(event, commitSize, () => setSize(String(field.size)))}
        />
      </label>
      {register && (
        <label className="diagram-field-check">
          <input type="checkbox" checked={field.reserved} onChange={(event) => props.onReserved(event.target.checked)} />
          <span>{text.reservedBits}</span>
        </label>
      )}
      <div className="diagram-field-actions">
        <button type="button" aria-label={text.moveFieldEarlier} title={text.moveFieldEarlier} disabled={!props.canMoveEarlier} onClick={() => props.onMove(-1)}>
          <ArrowUp size={15} aria-hidden />
        </button>
        <button type="button" aria-label={text.moveFieldLater} title={text.moveFieldLater} disabled={!props.canMoveLater} onClick={() => props.onMove(1)}>
          <ArrowDown size={15} aria-hidden />
        </button>
        <button type="button" aria-label={text.insertFieldAfter} title={text.insertFieldAfter} onClick={props.onInsertAfter}>
          <Plus size={15} aria-hidden />
        </button>
        <button type="button" className="danger" aria-label={text.deleteField} title={text.deleteField} onClick={props.onRemove}>
          <Trash2 size={15} aria-hidden />
        </button>
      </div>
    </div>
  );
}
