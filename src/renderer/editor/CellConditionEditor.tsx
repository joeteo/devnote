import type { Editor } from "@tiptap/core";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CELL_CONDITION_KINDS, cellConditionText, isRangeCondition, parseCellCondition, type CellConditionKind } from "@shared/table-formula/index.js";
import { CellBackgroundSwatches } from "./table-cell-format.js";
import type { CellBackground } from "./table.js";
import { editorText } from "./messages/index.js";

const SYMBOLS: Readonly<Partial<Record<CellConditionKind, string>>> = { gt: ">", ge: "≥", lt: "<", le: "≤", eq: "=", ne: "≠" };

/**
 * 칸 서식 막대 배경색 패널의 조건부 색: "조건 ▸" 를 펼치면 [종류 ▾] [값] → [색].
 * 고른 칸에 조건이 있으면 펼친 채로 연다. 색을 고르거나 Enter 로 고른 칸 모두에 넣는다
 */
export function CellConditionEditor({ editor, onDone }: { readonly editor: Editor; readonly onDone: () => void }) {
  const text = editorText();
  const attributes = { ...editor.getAttributes("tableHeader"), ...editor.getAttributes("tableCell") };
  const current = typeof attributes["when"] === "string" ? parseCellCondition(attributes["when"]) : null;
  const currentColor = current === null ? null : ((attributes["when-bg"] as CellBackground | undefined) ?? null);
  const [open, setOpen] = useState(current !== null);
  const [kind, setKind] = useState<CellConditionKind>(current?.kind ?? "gt");
  const [first, setFirst] = useState(current?.first ?? "");
  const [second, setSecond] = useState(current?.second ?? "");
  const [tried, setTried] = useState(false);
  const stored = cellConditionText({ kind, first, second });
  const valid = parseCellCondition(stored) !== null;
  const range = isRangeCondition(kind);

  const apply = (color: CellBackground | null): void => {
    if (color === null) {
      editor.chain().setCellCondition(null, null).run();
      onDone();
      return;
    }
    if (!valid) {
      setTried(true);
      return;
    }
    editor.chain().setCellCondition(stored, color).run();
    onDone();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    apply(currentColor ?? "red");
  };
  const invalid = tried && !valid;

  return (
    <div className="table-condition" role="group" aria-label={text.cellCondition}>
      <button type="button" className="table-condition-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
        {text.cellCondition}
      </button>
      {open && (
        <>
          <div className="table-condition-values">
            <ConditionKindSelect kind={kind} onChange={setKind} />
            <input
              className="table-condition-input"
              aria-label={range ? text.conditionMin : text.conditionValue}
              placeholder={range ? text.conditionMin : text.conditionValue}
              aria-invalid={invalid}
              value={first}
              spellCheck={false}
              onChange={(event) => setFirst(event.target.value)}
              onKeyDown={onKeyDown}
            />
            {range && (
              <>
                <span className="table-condition-dash" aria-hidden>
                  ~
                </span>
                <input
                  className="table-condition-input"
                  aria-label={text.conditionMax}
                  placeholder={text.conditionMax}
                  aria-invalid={invalid}
                  value={second}
                  spellCheck={false}
                  onChange={(event) => setSecond(event.target.value)}
                  onKeyDown={onKeyDown}
                />
              </>
            )}
          </div>
          <CellBackgroundSwatches current={currentColor} onPick={apply} noneLabel={text.noCellCondition} nameOf={text.cellConditionNamed} />
        </>
      )}
    </div>
  );
}

/** 조건 이름(기호가 있으면 함께): "이상 (≥)" */
function kindLabel(kind: CellConditionKind): string {
  const text = editorText();
  const names: Readonly<Record<CellConditionKind, string>> = {
    gt: text.conditionGreater,
    ge: text.conditionGreaterOrEqual,
    lt: text.conditionLess,
    le: text.conditionLessOrEqual,
    eq: text.conditionEqual,
    ne: text.conditionNotEqual,
    contains: text.conditionContains,
    inside: text.conditionInside,
    outside: text.conditionOutside,
  };
  const symbol = SYMBOLS[kind];
  return symbol === undefined ? names[kind] : `${names[kind]} (${symbol})`;
}

/** 조건 종류 고르기. 앱이 그리는 목록(↑↓·Enter·Esc) */
function ConditionKindSelect({ kind, onChange }: { readonly kind: CellConditionKind; readonly onChange: (kind: CellConditionKind) => void }) {
  const text = editorText();
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(kind);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!listOpen) return;
    const onDown = (event: MouseEvent): void => {
      if (!(event.target instanceof Node) || boxRef.current?.contains(event.target) !== true) setListOpen(false);
    };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [listOpen]);

  const pick = (next: CellConditionKind): void => {
    onChange(next);
    setListOpen(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    const index = CELL_CONDITION_KINDS.indexOf(active);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = CELL_CONDITION_KINDS[(index + step + CELL_CONDITION_KINDS.length) % CELL_CONDITION_KINDS.length]!;
      setActive(next);
      if (!listOpen) {
        setListOpen(true);
        setActive(kind);
      }
    } else if (event.key === "Enter" && listOpen) {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape" && listOpen) {
      event.preventDefault();
      event.stopPropagation();
      setListOpen(false);
    }
  };

  return (
    <div className="table-condition-kind" ref={boxRef}>
      <button
        type="button"
        role="combobox"
        aria-label={text.cellConditionKind}
        aria-expanded={listOpen}
        aria-haspopup="listbox"
        className="table-condition-kind-button"
        onClick={() => {
          setActive(kind);
          setListOpen((value) => !value);
        }}
        onKeyDown={onKeyDown}
      >
        <span>{kindLabel(kind)}</span>
        <ChevronDown size={12} aria-hidden />
      </button>
      {listOpen && (
        <div className="table-condition-kind-list" role="listbox" aria-label={text.cellConditionKind}>
          {CELL_CONDITION_KINDS.map((choice) => (
            <div
              key={choice}
              role="option"
              aria-selected={choice === kind}
              className={choice === active ? "table-condition-kind-option active" : "table-condition-kind-option"}
              onMouseEnter={() => setActive(choice)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(choice)}
            >
              {kindLabel(choice)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
