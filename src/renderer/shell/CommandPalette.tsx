import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { searchNotes } from "../tree/note-search.js";
import { selectOnly } from "../tree/selection.js";
import { noteKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { allCommands, onCommandsChanged, type AppCommand } from "./commands.js";
import { COMMAND_PREFIX, usePaletteStore } from "./palette-store.js";
import { useWorkspaceStore } from "./workspace-store.js";

const NOTE_LIMIT = 30;

interface Entry {
  readonly key: string;
  readonly title: string;
  /** 노트는 카테고리 경로, 명령은 비어 있다 */
  readonly detail: string;
  readonly shortcut?: string;
  readonly disabled: boolean;
  run(): void;
}

/** 이름 앞부분이 맞는 것부터, 그다음 중간에 든 것. 띄어 쓴 낱말은 모두 들어 있어야 한다. */
function filterCommands(commands: readonly AppCommand[], query: string): readonly AppCommand[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter((word) => word !== "");
  const matched = commands.filter((command) => words.every((word) => command.title.toLowerCase().includes(word)));
  const first = words[0];
  const rank = (command: AppCommand): number => (first !== undefined && command.title.toLowerCase().startsWith(first) ? 0 : 1);
  return [...matched].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "ko"));
}

function Shortcut({ value }: { readonly value: string }) {
  return (
    <span className="palette-shortcut">
      {value.split("+").map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  );
}

/** Ctrl+P(노트만)·Ctrl+Shift+P(명령만). 노트와 명령을 한 목록에 섞지 않는다. */
export function CommandPalette() {
  const { input } = usePaletteStore();
  const store = usePaletteStore.getState;
  const index = useTreeStore((state) => state.index);
  const [commandsVersion, setCommandsVersion] = useState(0);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const commandMode = input.startsWith(COMMAND_PREFIX);
  const query = commandMode ? input.slice(COMMAND_PREFIX.length) : input;

  useEffect(() => onCommandsChanged(() => setCommandsVersion((version) => version + 1)), []);
  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setActive(0), [input]);

  const entries: readonly Entry[] = useMemo(() => {
    if (commandMode) {
      return filterCommands(allCommands(), query).map((command) => ({
        key: command.id,
        title: command.title,
        detail: "",
        ...(command.shortcut === undefined ? {} : { shortcut: command.shortcut }),
        disabled: command.available?.() === false,
        run: () => command.run(),
      }));
    }
    return searchNotes(index, query, NOTE_LIMIT).map(({ note, trail }) => ({
      key: note.id,
      title: note.title,
      detail: trail,
      disabled: false,
      run: () => {
        const tree = useTreeStore.getState();
        tree.reveal(note.categoryPath);
        tree.setSelection(selectOnly(noteKey(note.categoryPath, note.fileName)));
        useWorkspaceStore.getState().open(note.id);
      },
    }));
    // 명령이 새로 등록되면 다시 거른다
  }, [commandMode, query, index, commandsVersion]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (entry: Entry | undefined): void => {
    if (entry === undefined || entry.disabled) return;
    store().hide();
    // 팔레트가 닫혀 초점이 앞 자리로 돌아간 뒤에 실행한다(편집기 명령이 편집기에 초점을 준다)
    requestAnimationFrame(() => entry.run());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (entries.length > 0) setActive((active + (event.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(entries[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      store().hide();
    }
  };

  return (
    <div className="palette-backdrop" onMouseDown={() => store().hide()}>
      <div className="palette" role="dialog" aria-label={commandMode ? "명령 팔레트" : "빠른 열기"} onMouseDown={(event) => event.stopPropagation()}>
        <div className="palette-input">
          <span className="palette-mode">{commandMode ? "명령" : "노트"}</span>
          <input
            ref={inputRef}
            type="text"
            aria-label={commandMode ? "명령 찾기" : "노트 이름으로 열기"}
            placeholder={commandMode ? "실행할 명령 이름" : "열 노트 이름 (> 를 치면 명령)"}
            spellCheck={false}
            value={input}
            onChange={(event) => store().setInput(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className="palette-list" role="listbox" aria-label={commandMode ? "명령" : "노트"} ref={listRef}>
          {entries.length === 0 && <p className="palette-empty">{commandMode ? "맞는 명령이 없습니다." : "맞는 노트가 없습니다."}</p>}
          {entries.map((entry, position) => (
            <div
              key={entry.key}
              role="option"
              aria-selected={position === active}
              aria-disabled={entry.disabled}
              className={position === active ? "palette-item active" : "palette-item"}
              onMouseMove={() => setActive(position)}
              onClick={() => choose(entry)}
            >
              <span className="palette-title">{entry.title}</span>
              {entry.detail !== "" && <span className="palette-detail">{entry.detail}</span>}
              {entry.shortcut !== undefined && <Shortcut value={entry.shortcut} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
