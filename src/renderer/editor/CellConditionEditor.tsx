import type { Editor } from "@tiptap/core";
import { useState, type KeyboardEvent } from "react";
import { CELL_COMPARE_KINDS, CELL_RANGE_KINDS, cellConditionText, isRangeCondition, parseCellCondition, type CellConditionKind } from "@shared/table-formula/index.js";
import { CellBackgroundSwatches } from "./table-cell-format.js";
import type { CellBackground } from "./table.js";
import { editorText } from "./messages/index.js";

const SYMBOLS: Readonly<Record<CellConditionKind, string | null>> = { gt: ">", ge: "≥", lt: "<", le: "≤", eq: "=", inside: null, outside: null };

/** 칸 서식 막대 배경색 패널의 조건부 색 한 줄: [조건] [값] → [색]. 색을 고르거나 Enter 로 고른 칸 모두에 넣는다 */
export function CellConditionEditor({ editor, onDone }: { readonly editor: Editor; readonly onDone: () => void }) {
  const text = editorText();
  const attributes = { ...editor.getAttributes("tableHeader"), ...editor.getAttributes("tableCell") };
  const current = typeof attributes["when"] === "string" ? parseCellCondition(attributes["when"]) : null;
  const currentColor = current === null ? null : ((attributes["when-bg"] as CellBackground | undefined) ?? null);
  const [kind, setKind] = useState<CellConditionKind>(current?.kind ?? "gt");
  const [first, setFirst] = useState(current?.first ?? "");
  const [second, setSecond] = useState(current?.second ?? "");
  const [tried, setTried] = useState(false);
  const stored = cellConditionText({ kind, first, second });
  const valid = parseCellCondition(stored) !== null;
  const kindName: Readonly<Record<CellConditionKind, string>> = {
    gt: text.conditionGreater,
    ge: text.conditionGreaterOrEqual,
    lt: text.conditionLess,
    le: text.conditionLessOrEqual,
    eq: text.conditionEqual,
    inside: text.conditionInside,
    outside: text.conditionOutside,
  };
  const kindButton = (choice: CellConditionKind) => (
    <button
      key={choice}
      type="button"
      role="radio"
      aria-checked={choice === kind}
      aria-label={kindName[choice]}
      title={kindName[choice]}
      className={choice === kind ? "table-condition-kind active" : "table-condition-kind"}
      onClick={() => setKind(choice)}
    >
      {SYMBOLS[choice] ?? kindName[choice]}
    </button>
  );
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
      <div className="table-condition-label">{text.cellCondition}</div>
      <div className="table-condition-kinds" role="radiogroup" aria-label={text.cellConditionKind}>
        <div className="table-condition-kind-row">{CELL_COMPARE_KINDS.map(kindButton)}</div>
        <div className="table-condition-kind-row">{CELL_RANGE_KINDS.map(kindButton)}</div>
      </div>
      <div className="table-condition-values">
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
    </div>
  );
}
