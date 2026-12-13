import { create } from "zustand";

/** 뒤로·앞으로 기록의 최대 길이 */
const HISTORY_LIMIT = 100;

/** 본문을 나눈 방향. right: 좌우, below: 상하 */
export type SplitDirection = "right" | "below";

export interface NoteReveal {
  readonly needles: readonly string[];
  /** 찾아갈 줄. 없으면 첫 결과 */
  readonly line: string | null;
  /** 같은 내용의 줄이 여럿일 때 그중 몇 번째인가(0부터) */
  readonly occurrence: number;
}

interface WorkspaceState {
  /** 본문 칸에 열린 노트들(왼쪽·위가 먼저). 둘까지이고 같은 노트는 한 번만 든다 */
  readonly panes: readonly string[];
  /** 칸이 둘일 때 나눈 방향. 하나 이하면 null */
  readonly split: SplitDirection | null;
  /** 작업 중인 칸의 노트. 툴바·명령·목차가 이 노트를 따른다. 이동해도 바뀌지 않도록 ID 로 가리킨다. */
  readonly openNoteId: string | null;
  /** 방금 만들어 아직 제목을 받지 않은 노트. 편집기 제목 칸이 비어 있고 커서가 거기 있다. */
  readonly untitledNoteId: string | null;
  /** 열었던 노트 ID 차례. Alt+←·Alt+→ 로 오간다 */
  readonly history: readonly string[];
  /** history 에서 지금 노트의 자리 */
  readonly historyIndex: number;
  /** 검색 결과로 연 노트에서 칠해 보일 낱말과 찾아갈 줄. 편집기가 받아 칠하고 그 자리로 옮긴 뒤 비운다 */
  readonly reveal: (NoteReveal & { readonly noteId: string; readonly request: number }) | null;
  /** 이미지·다이어그램 편집 화면이 노트 위에 열려 있다. 그동안 다른 노트로 바꾸지 않는다 */
  readonly overlayOpen: boolean;
  /** 편집 화면을 연 노트들. overlayOpen 은 이것이 비었는지다 */
  readonly overlayNotes: readonly string[];
  setOverlayOpen(noteId: string, open: boolean): void;
  /** 노트를 열고 그 안에서 낱말을 칠해 line 이 있는 곳으로 간다 */
  openAt(noteId: string, reveal: NoteReveal): void;
  takeReveal(noteId: string): NoteReveal | null;
  /** 작업 중인 칸에 연다. 반대쪽 칸에 열려 있으면 그 칸을 작업 중인 칸으로 바꾼다 */
  open(noteId: string): void;
  /** 새 노트를 열고 제목을 받는다. */
  openUntitled(noteId: string): void;
  /** 제목을 받았거나 그냥 떠났다. */
  titled(): void;
  /** 반대쪽 칸에 연다. 나뉘지 않았으면 그 방향으로 나눈다 */
  openBeside(noteId: string, direction: SplitDirection): void;
  /** 두 노트를 나란히 연다. first 가 왼쪽(위) */
  openPair(first: string, second: string, direction: SplitDirection): void;
  /** 그 노트가 열린 칸을 작업 중인 칸으로 */
  activate(noteId: string): void;
  /** 그 노트들이 열린 칸을 닫는다. 칸이 하나 남으면 한 화면이 된다 */
  closeNotes(noteIds: ReadonlySet<string>): void;
  /** 작업 중인 칸만 남긴다 */
  closeSplit(): void;
  /** 좌우 ↔ 상하 */
  toggleSplitDirection(): void;
  /** 뒤로(-1)·앞으로(1). exists 가 false 인 노트(지워진 것)는 건너뛴다. 옮겼으면 true */
  step(direction: -1 | 1, exists: (noteId: string) => boolean): boolean;
}

type Placement = Pick<WorkspaceState, "panes" | "split" | "openNoteId">;

/** 새로 열면 앞으로 기록은 버리고 뒤에 붙인다. 지금 노트를 다시 열면 그대로 둔다. */
function pushed(state: WorkspaceState, noteId: string): Pick<WorkspaceState, "history" | "historyIndex"> {
  if (state.history[state.historyIndex] === noteId) return { history: state.history, historyIndex: state.historyIndex };
  const history = [...state.history.slice(0, state.historyIndex + 1), noteId].slice(-HISTORY_LIMIT);
  return { history, historyIndex: history.length - 1 };
}

/** 작업 중인 칸에 둔다. 다른 칸에 이미 있으면 그 칸으로 옮겨 가기만 한다 */
export function placedInActivePane(state: Placement, noteId: string): Placement {
  if (state.panes.includes(noteId)) return { panes: state.panes, split: state.split, openNoteId: noteId };
  const panes = state.openNoteId === null ? [noteId] : state.panes.map((paneNoteId) => (paneNoteId === state.openNoteId ? noteId : paneNoteId));
  return { panes, split: state.split, openNoteId: noteId };
}

/** 반대쪽 칸에 둔다. 작업 중인 칸의 노트면 그대로 */
export function placedBeside(state: Placement, noteId: string, direction: SplitDirection): Placement {
  if (state.openNoteId === null) return placedInActivePane(state, noteId);
  if (state.openNoteId === noteId) return state;
  const kept = state.openNoteId;
  const panes = state.panes.length < 2 ? [kept, noteId] : state.panes.map((paneNoteId) => (paneNoteId === kept ? kept : noteId));
  return { panes, split: direction, openNoteId: noteId };
}

/** 그 노트들의 칸을 뺀다. 작업 중인 칸이 빠지면 남은 칸이 작업 중인 칸이 된다 */
export function withoutNotes(state: Placement, noteIds: ReadonlySet<string>): Placement {
  const panes = state.panes.filter((paneNoteId) => !noteIds.has(paneNoteId));
  if (panes.length === state.panes.length) return state;
  const openNoteId = state.openNoteId !== null && panes.includes(state.openNoteId) ? state.openNoteId : (panes[0] ?? null);
  return { panes, split: panes.length < 2 ? null : state.split, openNoteId };
}

export const useWorkspaceStore = create<WorkspaceState>()((set, get) => ({
  panes: [],
  split: null,
  openNoteId: null,
  untitledNoteId: null,
  history: [],
  historyIndex: -1,
  reveal: null,
  overlayOpen: false,
  overlayNotes: [],
  setOverlayOpen: (noteId, open) =>
    set((state) => {
      const others = state.overlayNotes.filter((id) => id !== noteId);
      const overlayNotes = open ? [...others, noteId] : others;
      return { overlayNotes, overlayOpen: overlayNotes.length > 0 };
    }),
  open: (noteId) => set((state) => ({ ...placedInActivePane(state, noteId), untitledNoteId: null, ...pushed(state, noteId) })),
  openUntitled: (noteId) => set((state) => ({ ...placedInActivePane(state, noteId), untitledNoteId: noteId, ...pushed(state, noteId) })),
  openAt: (noteId, reveal) =>
    set((state) => ({
      ...placedInActivePane(state, noteId),
      untitledNoteId: null,
      reveal: { ...reveal, noteId, request: (state.reveal?.request ?? 0) + 1 },
      ...pushed(state, noteId),
    })),
  takeReveal(noteId) {
    const pending = get().reveal;
    if (pending === null || pending.noteId !== noteId) return null;
    set({ reveal: null });
    return { needles: pending.needles, line: pending.line, occurrence: pending.occurrence };
  },
  titled: () => set({ untitledNoteId: null }),
  openBeside: (noteId, direction) =>
    set((state) => {
      const next = placedBeside(state, noteId, direction);
      return next === state ? {} : { ...next, untitledNoteId: null, ...pushed(state, noteId) };
    }),
  openPair: (first, second, direction) =>
    set((state) => (first === second ? {} : { panes: [first, second], split: direction, openNoteId: second, untitledNoteId: null, ...pushed(state, second) })),
  activate: (noteId) => set((state) => (state.panes.includes(noteId) && state.openNoteId !== noteId ? { openNoteId: noteId } : {})),
  closeNotes: (noteIds) =>
    set((state) => {
      const next = withoutNotes(state, noteIds);
      if (next === state) return {};
      const untitledNoteId = state.untitledNoteId !== null && noteIds.has(state.untitledNoteId) ? null : state.untitledNoteId;
      return { ...next, untitledNoteId };
    }),
  closeSplit: () =>
    set((state) => (state.openNoteId === null || state.panes.length < 2 ? {} : { panes: [state.openNoteId], split: null })),
  toggleSplitDirection: () => set((state) => (state.split === null ? {} : { split: state.split === "right" ? "below" : "right" })),
  step(direction, exists) {
    const { history, historyIndex } = get();
    for (let index = historyIndex + direction; index >= 0 && index < history.length; index += direction) {
      const noteId = history[index];
      if (noteId === undefined || !exists(noteId)) continue;
      set((state) => ({ ...placedInActivePane(state, noteId), untitledNoteId: null, historyIndex: index }));
      return true;
    }
    return false;
  },
}));
