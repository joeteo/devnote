import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { SelectMenu, type SelectOption } from "../../ui/SelectMenu.js";
import { diagramEditorText } from "../messages/index.js";
import { REGISTER_ACCESS } from "./register-fields.js";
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
  /** 레지스터 필드의 접근(RW·RO 등). 고칠 수 없는 값이면 칸을 두지 않는다 */
  readonly access?: { readonly value: string | null; readonly editable: boolean } | undefined;
  readonly onAccess?: ((access: string | null) => void) | undefined;
}

/** 접근 고르기: 없음, 흔한 접근, 코드에 적힌 다른 값 */
function accessOptions(current: string | null, none: string): SelectOption<string>[] {
  const values: string[] = [...REGISTER_ACCESS];
  if (current !== null && !values.includes(current)) values.push(current);
  return [{ value: "", label: none }, ...values.map((value) => ({ value, label: value }))];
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
      {register && props.access?.editable === true && props.onAccess !== undefined && (
        <div className="diagram-field-row">
          <span>{text.access}</span>
          <SelectMenu
            label={text.access}
            value={props.access.value ?? ""}
            options={accessOptions(props.access.value, text.accessNone)}
            triggerClassName="diagram-field-select"
            onChange={(next) => props.onAccess?.(next === "" ? null : next)}
          />
        </div>
      )}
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
