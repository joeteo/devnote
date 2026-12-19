import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { diagramEditorText } from "../messages/index.js";
import type { DiagramField } from "./field-document.js";
import { REGISTER_ACCESS } from "./register-fields.js";

/**
 * 고른 패킷·레지스터 필드를 고치는 창(설계서 9.5절). 패킷은 그림 오른쪽 위, 레지스터는 고른 필드 바로 옆에 뜬다.
 * 글 칸은 Enter 나 칸을 떠날 때 넣는다. 패킷은 크기와 차례로, 레지스터는 데이터시트처럼 비트 자리로 고친다.
 */

export interface FieldPanelProps {
  readonly field: DiagramField;
  readonly onRename: (name: string) => void;
  readonly onRemove: () => void;
  /** 패킷: 크기·차례 */
  readonly packet?: {
    readonly canMoveEarlier: boolean;
    readonly canMoveLater: boolean;
    readonly onResize: (size: number) => void;
    readonly onMove: (delta: -1 | 1) => void;
    readonly onInsertAfter: () => void;
  } | undefined;
  /** 레지스터: 비트 자리와 접근. onRange 는 다른 필드와 겹치면 false */
  readonly register?: {
    readonly msb: number;
    readonly lsb: number;
    readonly onRange: (msb: number, lsb: number) => boolean;
    readonly access: { readonly value: string | null; readonly editable: boolean };
    readonly onAccess: (access: string | null) => void;
  } | undefined;
  /** 바뀔 때마다 이름 칸에 들어가 글을 고른다(그림을 더블클릭할 때) */
  readonly focusName?: number | undefined;
}

/** Enter 로 넣고 Esc 로 되돌린다. Esc 가 편집 화면을 닫지 않게 막는다 */
function onTextKey(event: ReactKeyboardEvent<HTMLInputElement>, commit: () => void, reset: () => void): void {
  if (event.key === "Enter") {
    event.preventDefault();
    commit();
  } else if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    reset();
    event.currentTarget.blur();
  }
}

export function FieldPanel(props: FieldPanelProps) {
  const { field, packet, register } = props;
  const text = diagramEditorText();
  const [name, setName] = useState(field.name);
  const [size, setSize] = useState(String(field.size));
  const [msb, setMsb] = useState(String(register?.msb ?? 0));
  const [lsb, setLsb] = useState(String(register?.lsb ?? 0));
  const [rangeTaken, setRangeTaken] = useState(false);
  const [access, setAccess] = useState(register?.access.value ?? "");
  const nameRef = useRef<HTMLInputElement>(null);
  const accessList = useId();

  useEffect(() => {
    if (props.focusName === undefined) return;
    nameRef.current?.focus();
    nameRef.current?.select();
  }, [props.focusName]);

  const commitName = (): void => {
    if (name.trim() !== field.name) props.onRename(name);
  };
  const commitSize = (): void => {
    const value = Number(size);
    if (packet !== undefined && Number.isInteger(value) && value >= 1 && value !== field.size) packet.onResize(value);
    else setSize(String(field.size));
  };
  const resetRange = (): void => {
    setMsb(String(register?.msb ?? 0));
    setLsb(String(register?.lsb ?? 0));
    setRangeTaken(false);
  };
  const commitRange = (): void => {
    if (register === undefined) return;
    const high = Number(msb);
    const low = Number(lsb);
    if (!Number.isInteger(high) || !Number.isInteger(low) || high < 0 || low < 0) {
      resetRange();
      return;
    }
    if (high === register.msb && low === register.lsb) return;
    setRangeTaken(!register.onRange(high, low));
  };
  const commitAccess = (): void => {
    const next = access.trim();
    if (register !== undefined && next !== (register.access.value ?? "")) register.onAccess(next === "" ? null : next);
  };

  return (
    <div className="diagram-field-panel" role="group" aria-label={text.field} onMouseDown={(event) => event.stopPropagation()}>
      <label className="diagram-field-row">
        <span>{text.fieldName}</span>
        <input
          ref={nameRef}
          type="text"
          value={name}
          placeholder={field.reserved ? text.reservedBits : undefined}
          spellCheck={false}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => onTextKey(event, commitName, () => setName(field.name))}
        />
      </label>
      {packet !== undefined && (
        <label className="diagram-field-row">
          <span>{text.fieldSize}</span>
          <input
            type="number"
            min={1}
            step={1}
            value={size}
            onChange={(event) => setSize(event.target.value)}
            onBlur={commitSize}
            onKeyDown={(event) => onTextKey(event, commitSize, () => setSize(String(field.size)))}
          />
        </label>
      )}
      {register !== undefined && (
        <div className="diagram-field-row">
          <span>{text.bitRange}</span>
          <div className={rangeTaken ? "diagram-field-range taken" : "diagram-field-range"} title={rangeTaken ? text.rangeTaken : undefined}>
            {[
              { label: text.highBit, value: msb, set: setMsb },
              { label: text.lowBit, value: lsb, set: setLsb },
            ].map((bit, at) => (
              <span key={bit.label} className="diagram-field-range-part">
                {at === 1 && <span aria-hidden>:</span>}
                <input
                  type="number"
                  min={0}
                  step={1}
                  aria-label={bit.label}
                  aria-invalid={rangeTaken}
                  value={bit.value}
                  disabled={field.reserved}
                  onChange={(event) => {
                    bit.set(event.target.value);
                    setRangeTaken(false);
                  }}
                  onBlur={commitRange}
                  onKeyDown={(event) => onTextKey(event, commitRange, resetRange)}
                />
              </span>
            ))}
          </div>
        </div>
      )}
      {register !== undefined && register.access.editable && !field.reserved && (
        <label className="diagram-field-row">
          <span>{text.access}</span>
          <input
            type="text"
            list={accessList}
            value={access}
            spellCheck={false}
            onChange={(event) => setAccess(event.target.value)}
            onBlur={commitAccess}
            onKeyDown={(event) => onTextKey(event, commitAccess, () => setAccess(register.access.value ?? ""))}
          />
          <datalist id={accessList}>
            {REGISTER_ACCESS.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </label>
      )}
      <div className="diagram-field-actions">
        {packet !== undefined && (
          <>
            <button type="button" aria-label={text.moveFieldEarlier} title={text.moveFieldEarlier} disabled={!packet.canMoveEarlier} onClick={() => packet.onMove(-1)}>
              <ArrowUp size={15} aria-hidden />
            </button>
            <button type="button" aria-label={text.moveFieldLater} title={text.moveFieldLater} disabled={!packet.canMoveLater} onClick={() => packet.onMove(1)}>
              <ArrowDown size={15} aria-hidden />
            </button>
            <button type="button" aria-label={text.insertFieldAfter} title={text.insertFieldAfter} onClick={packet.onInsertAfter}>
              <Plus size={15} aria-hidden />
            </button>
          </>
        )}
        <button type="button" className="danger" aria-label={text.deleteField} title={text.deleteField} disabled={field.reserved} onClick={props.onRemove}>
          <Trash2 size={15} aria-hidden />
        </button>
      </div>
    </div>
  );
}
