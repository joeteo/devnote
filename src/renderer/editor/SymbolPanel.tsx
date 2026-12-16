import type { Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { symbolsFromInput } from "@shared/app-settings.js";
import { useSettingsStore } from "../shell/settings-store.js";
import { focusEditorNow } from "./focus-now.js";
import { editorText } from "./messages/index.js";
import { dropIndexAt, movedSymbol } from "./symbol-order.js";

interface SymbolPanelProps {
  readonly editor: Editor;
  readonly close: () => void;
}

/** 이만큼 움직여야 끌기다. 덜 움직이면 누른 것으로 본다 */
const DRAG_THRESHOLD = 4;
const FLASH_MS = 900;

interface Drag {
  readonly from: number;
  readonly to: number;
}

/** 툴바 기호 창: 내가 모아 둔 기호를 눌러 넣고, 붙여 넣어 더하고, 끌어서 순서를 바꾼다 */
export function SymbolPanel({ editor, close }: SymbolPanelProps) {
  const text = editorText();
  const symbols = useSettingsStore((state) => state.app.symbols);
  const save = (next: readonly string[]): void => void useSettingsStore.getState().updateApp({ symbols: next });
  const [input, setInput] = useState("");
  const [editing, setEditing] = useState(false);
  /** 방금 더했거나 이미 있던 기호. 잠깐 강조한다 */
  const [flashed, setFlashed] = useState<readonly string[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const press = useRef<{ readonly index: number; readonly x: number; readonly y: number } | null>(null);
  const dragged = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    if (flashed.length === 0) return;
    const timer = window.setTimeout(() => setFlashed([]), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flashed]);

  const insert = (symbol: string): void => {
    close();
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.insertText(symbol);
        return true;
      })
      .run();
  };

  const entered = symbolsFromInput(input);
  const add = (): void => {
    if (entered.length === 0) return;
    const added = entered.filter((symbol) => !symbols.includes(symbol));
    if (added.length > 0) save([...symbols, ...added]);
    setFlashed(entered);
    setInput("");
    inputRef.current?.focus();
  };

  const dropIndex = (event: PointerEvent): number => {
    const cells = [...(gridRef.current?.querySelectorAll(".symbol-cell") ?? [])].map((cell) => cell.getBoundingClientRect());
    return dropIndexAt(cells, event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const start = press.current;
    if (start === null) return;
    if (!dragged.current) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
      dragged.current = true;
      gridRef.current?.setPointerCapture(event.pointerId);
    }
    setDrag({ from: start.index, to: dropIndex(event) });
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    const start = press.current;
    press.current = null;
    setDrag(null);
    if (start === null || !dragged.current) return;
    const next = movedSymbol(symbols, start.index, dropIndex(event));
    if (next !== symbols) save(next);
  };

  const cellClass = (symbol: string, index: number): string => {
    const names = ["symbol-cell"];
    if (flashed.includes(symbol)) names.push("flashed");
    if (drag !== null) {
      if (drag.from === index) names.push("dragging");
      if (drag.to === index) names.push("drop-before");
      if (drag.to === symbols.length && index === symbols.length - 1) names.push("drop-after");
    }
    return names.join(" ");
  };

  return (
    <div
      className="symbol-panel"
      role="dialog"
      aria-label={text.mySymbols}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
          focusEditorNow(editor);
        }
      }}
    >
      <div className="symbol-panel-head">
        <span>{text.mySymbols}</span>
        {symbols.length > 0 && (
          <button type="button" onClick={() => setEditing(!editing)}>
            {editing ? text.doneEditingSymbols : text.editSymbols}
          </button>
        )}
      </div>
      {symbols.length === 0 ? (
        <p className="symbol-panel-empty">{text.noSymbols}</p>
      ) : (
        <div
          ref={gridRef}
          className={editing ? "symbol-grid editing" : "symbol-grid"}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            press.current = null;
            setDrag(null);
          }}
        >
          {symbols.map((symbol, index) => (
            <div
              key={symbol}
              className={cellClass(symbol, index)}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                press.current = { index, x: event.clientX, y: event.clientY };
                dragged.current = false;
              }}
            >
              <button
                type="button"
                className="symbol-insert"
                aria-label={text.insertSymbol(symbol)}
                onClick={() => {
                  // 끌어 옮긴 뒤의 누르기와 편집 중 누르기는 넣기가 아니다
                  if (!dragged.current && !editing) insert(symbol);
                }}
              >
                {symbol}
              </button>
              {editing && (
                <button type="button" className="symbol-remove" aria-label={text.removeSymbol(symbol)} onClick={() => !dragged.current && save(symbols.filter((other) => other !== symbol))}>
                  <X size={8} strokeWidth={3} aria-hidden />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="symbol-panel-add">
        <input
          ref={inputRef}
          type="text"
          value={input}
          placeholder={text.symbolPlaceholder}
          aria-label={text.symbolPlaceholder}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            add();
          }}
        />
        <button type="button" disabled={entered.length === 0} onClick={add}>
          {text.addSymbol}
        </button>
      </div>
    </div>
  );
}
