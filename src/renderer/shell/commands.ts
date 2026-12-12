import { useEffect } from "react";

/**
 * 앱의 명령. 명령 팔레트가 이 목록을 그대로 보여 주고, 단축키도 여기서 받는다(설계서 9.3절).
 * "팔레트에 없는 기능이 없다" 가 원칙이라 기능을 만들면 여기에 등록한다.
 */
export interface AppCommand {
  readonly id: string;
  /** 팔레트에 보이는 이름. 합니다체가 아닌 동작 이름("모든 노트에서 찾기") */
  readonly title: string;
  /** "Ctrl+Shift+F" 처럼 쓴다. 화면에 그대로 보인다. 편집기 안에서만 도는 단축키는 handledElsewhere 로 둔다 */
  readonly shortcut?: string;
  /** 단축키를 다른 곳(편집기 확장 등)이 받는다. 팔레트에는 보이지만 여기서 키를 받지 않는다 */
  readonly handledElsewhere?: boolean;
  /** 지금 쓸 수 없으면 false. 팔레트에서 흐리게 보인다 */
  readonly available?: () => boolean;
  run(): void;
}

const commands = new Map<string, AppCommand>();
const listeners = new Set<() => void>();

/** 등록 해제 함수를 돌려준다. 같은 id 를 다시 등록하면 바꾼다. */
export function registerCommand(command: AppCommand): () => void {
  commands.set(command.id, command);
  for (const listener of listeners) listener();
  return () => {
    if (commands.get(command.id) !== command) return;
    commands.delete(command.id);
    for (const listener of listeners) listener();
  };
}

export function allCommands(): readonly AppCommand[] {
  return [...commands.values()];
}

export function runCommand(id: string): boolean {
  const command = commands.get(id);
  if (command === undefined || command.available?.() === false) return false;
  command.run();
  return true;
}

export function onCommandsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

interface ParsedShortcut {
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly code: string;
}

/** "Ctrl+Shift+F" → 키 자리. 한글 입력기가 key 를 "Process" 로 보내도 자리(code)는 같다. */
export function parseShortcut(shortcut: string): ParsedShortcut | null {
  const parts = shortcut.split("+");
  const key = parts.pop();
  if (key === undefined || key === "") return null;
  const code = /^[A-Z]$/.test(key)
    ? `Key${key}`
    : /^[0-9]$/.test(key)
      ? `Digit${key}`
      : ({ "/": "Slash", "←": "ArrowLeft", "→": "ArrowRight", ",": "Comma", ".": "Period", "=": "Equal", "-": "Minus" } as Record<string, string>)[key] ?? key;
  return { ctrl: parts.includes("Ctrl"), shift: parts.includes("Shift"), alt: parts.includes("Alt"), code };
}

export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parsed = parseShortcut(shortcut);
  if (parsed === null) return false;
  return (
    parsed.code === event.code &&
    parsed.ctrl === (event.ctrlKey || event.metaKey) &&
    parsed.shift === event.shiftKey &&
    parsed.alt === event.altKey
  );
}

/** 창 전체에서 명령 단축키를 받는다. App 에서 한 번 부른다. */
export function useCommandShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return;
      for (const command of commands.values()) {
        if (command.shortcut === undefined || command.handledElsewhere === true) continue;
        if (!matchesShortcut(event, command.shortcut)) continue;
        event.preventDefault();
        if (command.available?.() !== false) command.run();
        return;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
