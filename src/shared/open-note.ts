/**
 * 노트를 앱에서 열어 달라는 실행 인자(설계서 11.6절). MCP 의 open_in_app 이 앱 실행 파일을 이 인자로 띄운다.
 * 앱이 떠 있으면 새 실행은 그 앱에 인자를 넘기고 끝나고(단일 실행), 꺼져 있으면 켜면서 연다.
 */
export const OPEN_NOTE_FLAG = "--open-note";

const NOTE_ID = /^n_[0-9a-f]{12}$/;

/** 실행 인자에서 열 노트 ID. 없거나 노트 ID 가 아니면 null */
export function openNoteRequestOf(argv: readonly string[]): string | null {
  const at = argv.indexOf(OPEN_NOTE_FLAG);
  const id = at < 0 ? undefined : argv[at + 1];
  return id !== undefined && NOTE_ID.test(id) ? id : null;
}

/** 단일 실행 잠금에 실어 떠 있는 앱에 넘기는 값. 실행 인자는 Chromium 이 순서를 바꿀 수 있어 따로 싣는다 */
export interface OpenNoteHandoff {
  readonly openNote: string;
}

export function openNoteHandoffOf(data: unknown): string | null {
  const id = typeof data === "object" && data !== null ? (data as Partial<OpenNoteHandoff>).openNote : undefined;
  return typeof id === "string" && NOTE_ID.test(id) ? id : null;
}
