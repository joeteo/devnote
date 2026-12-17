import { create } from "zustand";
import { lastNoteView, type NoteView } from "./note-view-memory.js";

/** 뒤로·앞으로 기록의 최대 길이 */
const HISTORY_LIMIT = 100;

/** 본문을 나눈 방향. right: 좌우, below: 상하 */
export type SplitDirection = "right" | "below";

/** 본문 칸 하나에 열린 노트. null 은 분할 버튼으로 만든 빈 칸 */
export type PaneNote = string | null;

const isNote = (paneNote: PaneNote): paneNote is string => paneNote !== null;

/** 노트를 연 뒤 갈 자리. matches: 검색 결과의 낱말을 칠하고 그 줄로, heading: 제목 링크의 제목으로, view: 뒤로·앞으로에서 보던 자리로 */
export type NoteReveal =
  | {
      readonly kind: "matches";
      readonly needles: readonly string[];
      /** 찾아갈 줄. 없으면 첫 결과 */
      readonly line: string | null;
      /** 같은 내용의 줄이 여럿일 때 그중 몇 번째인가(0부터) */
      readonly occurrence: number;
    }
  | { readonly kind: "heading"; readonly headingId: string }
  | { readonly kind: "view"; readonly view: NoteView };

interface WorkspaceState {
  /** 본문 칸에 열린 노트들(왼쪽·위가 먼저). 둘까지이고 같은 노트는 한 번만 든다. 빈 칸(null)은 노트 칸과 함께일 때만 있다 */
  readonly panes: readonly PaneNote[];
  /** 칸이 둘일 때 나눈 방향. 하나 이하면 null */
  readonly split: SplitDirection | null;
  /** 작업 중인 칸의 노트. 툴바·명령·목차가 이 노트를 따른다. 이동해도 바뀌지 않도록 ID 로 가리킨다. 빈 칸이 작업 중이면 null */
  readonly openNoteId: string | null;
  /** 방금 만들어 아직 제목을 받지 않은 노트. 편집기 제목 칸이 비어 있고 커서가 거기 있다. */
  readonly untitledNoteId: string | null;
  /** 열었던 노트 ID 차례. Alt+←·Alt+→ 로 오간다 */
  readonly history: readonly string[];
  /** history 에서 지금 노트의 자리 */
  readonly historyIndex: number;
  /** history 의 칸마다 그 노트를 떠날 때 보던 자리 */
  readonly historyViews: readonly (NoteView | null)[];
  /** 연 노트에서 갈 자리(검색 결과의 줄, 제목 링크의 제목). 편집기가 받아 그 자리로 옮긴 뒤 비운다 */
  readonly reveal: { readonly target: NoteReveal; readonly noteId: string; readonly request: number } | null;
  /** 이미지·다이어그램 편집 화면이 노트 위에 열려 있다. 그동안 다른 노트로 바꾸지 않는다 */
  readonly overlayOpen: boolean;
  /** 편집 화면을 연 노트들. overlayOpen 은 이것이 비었는지다 */
  readonly overlayNotes: readonly string[];
  setOverlayOpen(noteId: string, open: boolean): void;
  /** 노트를 열고 그 안의 자리로 간다 */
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
  /** 빈 칸을 작업 중인 칸으로 */
  activateEmptyPane(): void;
  /** 분할 버튼. 나뉘지 않았으면 그 방향에 빈 칸을 만들고, 다른 방향이면 방향만 바꾸고, 같은 방향이면 닫는다 */
  toggleSplit(direction: SplitDirection): void;
  closeEmptyPane(): void;
  /** 그 노트들이 열린 칸을 닫는다. 칸이 하나 남으면 한 화면이 된다 */
  closeNotes(noteIds: ReadonlySet<string>): void;
  /** 빈 칸이 있으면 빈 칸을, 없으면 작업 중이 아닌 칸을 닫는다 */
  closeSplit(): void;
  /** 좌우 ↔ 상하 */
  toggleSplitDirection(): void;
  /** 뒤로(-1)·앞으로(1). exists 가 false 인 노트(지워진 것)는 건너뛴다. 옮겼으면 true */
  step(direction: -1 | 1, exists: (noteId: string) => boolean): boolean;
}

type Placement = Pick<WorkspaceState, "panes" | "split" | "openNoteId">;

/** 새로 열면 앞으로 기록은 버리고 뒤에 붙인다. 지금 노트를 다시 열면 그대로 둔다. */
function pushed(state: WorkspaceState, noteId: string): Pick<WorkspaceState, "history" | "historyIndex" | "historyViews"> {
  if (state.history[state.historyIndex] === noteId) return { history: state.history, historyIndex: state.historyIndex, historyViews: state.historyViews };
  const history = [...state.history.slice(0, state.historyIndex + 1), noteId].slice(-HISTORY_LIMIT);
  const historyViews = [...viewsLeaving(state).slice(0, state.historyIndex + 1), null].slice(-HISTORY_LIMIT);
  return { history, historyIndex: history.length - 1, historyViews };
}

/** 지금 칸의 노트를 떠나며 보던 자리를 그 칸에 담는다 */
function viewsLeaving(state: WorkspaceState): (NoteView | null)[] {
  const views = state.history.map((_, index) => state.historyViews[index] ?? null);
  const current = state.history[state.historyIndex];
  if (current !== undefined) views[state.historyIndex] = lastNoteView(current);
  return views;
}

/** 작업 중인 칸(빈 칸 포함)에 둔다. 다른 칸에 이미 있으면 그 칸으로 옮겨 가기만 한다 */
export function placedInActivePane(state: Placement, noteId: string): Placement {
  if (state.panes.includes(noteId)) return { panes: state.panes, split: state.split, openNoteId: noteId };
  const panes = state.panes.length === 0 ? [noteId] : state.panes.map((paneNote) => (paneNote === state.openNoteId ? noteId : paneNote));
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

/** 그 노트들의 칸을 뺀다. 작업 중인 칸이 빠지면 남은 노트 칸이 작업 중인 칸이 된다. 빈 칸만 남으면 다 닫는다 */
export function withoutNotes(state: Placement, noteIds: ReadonlySet<string>): Placement {
  const remaining = state.panes.filter((paneNote) => paneNote === null || !noteIds.has(paneNote));
  if (remaining.length === state.panes.length) return state;
  const panes = remaining.some(isNote) ? remaining : [];
  const openNoteId = panes.includes(state.openNoteId) ? state.openNoteId : (panes.find(isNote) ?? null);
  return { panes, split: panes.length < 2 ? null : state.split, openNoteId };
}

/** 분할 버튼을 누른 뒤. 새 빈 칸이 작업 중인 칸이 된다 */
export function toggledSplit(state: Placement, direction: SplitDirection): Placement {
  if (state.panes.length === 0) return state;
  if (state.split === null) return { panes: [...state.panes, null], split: direction, openNoteId: null };
  if (state.split !== direction) return { panes: state.panes, split: direction, openNoteId: state.openNoteId };
  return withSplitClosed(state);
}

/** 한 칸만 남긴다. 빈 칸이 있으면 노트 칸을, 없으면 작업 중인 칸을 남긴다 */
export function withSplitClosed(state: Placement): Placement {
  if (state.panes.length < 2) return state;
  const kept = state.panes.includes(null) ? state.panes.find(isNote) : state.openNoteId;
  return kept === undefined || kept === null ? state : { panes: [kept], split: null, openNoteId: kept };
}

export const useWorkspaceStore = create<WorkspaceState>()((set, get) => ({
  panes: [],
  split: null,
  openNoteId: null,
  untitledNoteId: null,
  history: [],
  historyIndex: -1,
  historyViews: [],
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
      reveal: { target: reveal, noteId, request: (state.reveal?.request ?? 0) + 1 },
      ...pushed(state, noteId),
    })),
  takeReveal(noteId) {
    const pending = get().reveal;
    if (pending === null || pending.noteId !== noteId) return null;
    set({ reveal: null });
    return pending.target;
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
  activateEmptyPane: () => set((state) => (state.panes.includes(null) && state.openNoteId !== null ? { openNoteId: null } : {})),
  toggleSplit: (direction) => set((state) => toggledSplit(state, direction)),
  closeEmptyPane: () => set((state) => (state.panes.includes(null) ? withSplitClosed(state) : {})),
  closeNotes: (noteIds) =>
    set((state) => {
      const next = withoutNotes(state, noteIds);
      if (next === state) return {};
      const untitledNoteId = state.untitledNoteId !== null && noteIds.has(state.untitledNoteId) ? null : state.untitledNoteId;
      return { ...next, untitledNoteId };
    }),
  closeSplit: () => set((state) => withSplitClosed(state)),
  toggleSplitDirection: () => set((state) => (state.split === null ? {} : { split: state.split === "right" ? "below" : "right" })),
  step(direction, exists) {
    const { history, historyIndex } = get();
    for (let index = historyIndex + direction; index >= 0 && index < history.length; index += direction) {
      const noteId = history[index];
      if (noteId === undefined || !exists(noteId)) continue;
      set((state) => {
        const historyViews = viewsLeaving(state);
        const view = historyViews[index] ?? null;
        const reveal = view === null ? state.reveal : { target: { kind: "view" as const, view }, noteId, request: (state.reveal?.request ?? 0) + 1 };
        return { ...placedInActivePane(state, noteId), untitledNoteId: null, historyIndex: index, historyViews, reveal };
      });
      return true;
    }
    return false;
  },
}));
