import { create } from "zustand";
import type { UnreadableNote } from "@shared/search/index.js";
import { labeledId } from "./copy-reference.js";
import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";

/**
 * 저장 형식에 맞지 않아 읽기 전용으로 열리는 노트들(설계서 13절). 업데이트 뒤나 파일을 밖에서 고친 뒤 생긴다.
 * 색인이 노트를 읽을 때 검사해 둔 것을 받아 상태바에 수를, 목록 창에 노트를 보인다.
 */
interface UnreadableStore {
  readonly notes: readonly UnreadableNote[];
  readonly listOpen: boolean;
  refresh(): Promise<void>;
  showList(): void;
  closeList(): void;
}

export const useUnreadableStore = create<UnreadableStore>()((set) => ({
  notes: [],
  listOpen: false,
  async refresh() {
    try {
      set({ notes: await window.devnote.search.unreadable() });
    } catch {
      // 색인을 읽지 못하면 지난 목록을 둔다. 검색이 같은 오류를 따로 알린다
    }
  },
  showList: () => set({ listOpen: true }),
  closeList: () => set({ listOpen: false }),
}));

/** 앱을 띄울 때 한 번. 색인이 바뀔 때마다 다시 받는다 */
export function watchUnreadable(): () => void {
  const refresh = (): void => void useUnreadableStore.getState().refresh();
  refresh();
  return window.devnote.search.onUpdated(refresh);
}

/** AI(MCP)에게 맡길 문장. 노트를 주면 그 노트만 가리킨다 */
export function copyFixRequest(note?: { readonly title: string; readonly id: string | null }): void {
  const text = shellText();
  const request = note === undefined ? text.fixRequestForAll : text.fixRequestForNote(note.id === null ? note.title : labeledId(note.title, note.id));
  void navigator.clipboard.writeText(request).then(
    () => reportNotice({ level: "info", text: text.fixRequestCopied }),
    (cause: unknown) => reportError(text.couldNotCopy, cause),
  );
}
