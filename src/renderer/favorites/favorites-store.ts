import { create } from "zustand";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import type { ContextMenuItem } from "../ui/ContextMenu.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { allFavorite, movedFavorites, toggledFavorites, type DropPlace } from "./favorites-model.js";
import { favoritesText } from "./messages/index.js";

interface FavoritesState {
  /** vault.json 의 즐겨찾기 노트 ID. 트리에 없는 것도 들어 있다 */
  readonly ids: readonly string[];
  load(): Promise<void>;
  save(next: readonly string[]): Promise<void>;
}

export const useFavoritesStore = create<FavoritesState>()((set, get) => ({
  ids: [],

  async load() {
    set({ ids: await window.devnote.vault.favorites() });
  },

  async save(next) {
    const previous = get().ids;
    set({ ids: next });
    try {
      set({ ids: await window.devnote.vault.updateFavorites(next) });
    } catch (cause) {
      set({ ids: previous });
      reportError(favoritesText().saveFailed, cause);
    }
  },
}));

export function toggleFavorites(notes: readonly TreeNoteNode[]): Promise<void> {
  const store = useFavoritesStore.getState();
  return store.save(toggledFavorites(store.ids, notes.map((note) => note.id)));
}

export function moveFavorites(moved: readonly string[], target: string, place: DropPlace): Promise<void> {
  const store = useFavoritesStore.getState();
  return store.save(movedFavorites(store.ids, moved, target, place));
}

/** 즐겨찾기를 모두 뺀다. 되돌리면 그사이 더한 것은 뒤에 남긴다. shown 은 칸에 보이던 노트 수 */
export async function removeAllFavorites(shown: number): Promise<void> {
  const removed = useFavoritesStore.getState().ids;
  await useFavoritesStore.getState().save([]);
  // 저장하지 못하면 목록이 그대로 돌아오고 오류는 이미 알렸다
  if (useFavoritesStore.getState().ids.length > 0) return;
  const text = favoritesText();
  const undo = (): void => {
    const { ids, save } = useFavoritesStore.getState();
    void save([...removed, ...ids.filter((id) => !removed.includes(id))]);
  };
  reportNotice({ level: "info", text: text.removedAll(shown), action: { label: text.undo, run: undo } });
}

/** 트리 우클릭 항목. 고른 노트가 모두 즐겨찾기면 해제, 아니면 추가 */
export function favoriteMenuItem(notes: readonly TreeNoteNode[]): ContextMenuItem {
  const text = favoritesText();
  const remove = allFavorite(useFavoritesStore.getState().ids, notes.map((note) => note.id));
  return { label: remove ? text.removeFavorite : text.addFavorite, run: () => void toggleFavorites(notes) };
}

const OPEN_KEY = "devnote.favoritesOpen";

/** 즐겨찾기 칸 펼침. 이 PC 의 화면 취향이라 브라우저 저장소에 둔다 */
export function loadFavoritesOpen(): boolean {
  return localStorage.getItem(OPEN_KEY) !== "false";
}

export function saveFavoritesOpen(open: boolean): void {
  localStorage.setItem(OPEN_KEY, String(open));
}
