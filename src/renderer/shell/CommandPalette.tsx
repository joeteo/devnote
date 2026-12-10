import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { searchNotes } from "../tree/note-search.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { useTreeStore } from "../tree/tree-store.js";
import { allCommands, onCommandsChanged, type AppCommand } from "./commands.js";
import { COMMAND_PREFIX, usePaletteStore } from "./palette-store.js";
import { compareText } from "@shared/i18n/index.js";
import { shortcutKeys } from "../ui/shortcut-label.js";
import { shellText } from "./messages/index.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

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
  return [...matched].sort((a, b) => rank(a) - rank(b) || compareText(a.title, b.title));
}

function Shortcut({ value }: { readonly value: string }) {
  return (
    <span className="palette-shortcut">
      {shortcutKeys(value).map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  );
}

/** Ctrl+P(노트만)·Ctrl+Shift+P(명령만). 노트와 명령을 한 목록에 섞지 않는다. */
export function CommandPalette() {
  useRestoreFocus();
  const text = shellText();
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
      run: () => revealAndOpenNote(note),
    }));
    // 명령이 새로 등록되면 다시 거른다
  }, [commandMode, query, index, commandsVersion]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (entry: Entry | undefined): void => {
    if (entry === undefined || entry.disabled) return;
    store().hide();
    // 바로 실행한다. 편집기 명령은 그 자리에서 편집기로 초점을 옮기므로 이어 친 키가 사라지지 않는다
    entry.run();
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
      <div className="palette" role="dialog" aria-label={commandMode ? text.commandPalette : text.quickOpen} onMouseDown={(event) => event.stopPropagation()}>
        <div className="palette-input">
          <span className="palette-mode">{commandMode ? text.commandsMode : text.notesMode}</span>
          <input
            ref={inputRef}
            type="text"
            aria-label={commandMode ? text.searchCommands : text.openNoteByName}
            placeholder={commandMode ? text.commandPlaceholder : text.notePlaceholder}
            spellCheck={false}
            value={input}
            onChange={(event) => store().setInput(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className="palette-list" role="listbox" aria-label={commandMode ? text.commandsMode : text.notesMode} ref={listRef}>
          {entries.length === 0 && <p className="palette-empty">{commandMode ? text.noMatchingCommands : text.noMatchingNotes}</p>}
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
