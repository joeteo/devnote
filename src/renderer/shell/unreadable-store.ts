import { create } from "zustand";
import type { UnreadableNote } from "@shared/search.js";
import { labeledId } from "./copy-reference.js";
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
  const target = note === undefined ? "DevNote가 읽지 못하는 노트들을 check_notes로 찾아" : `DevNote가 읽지 못하는 노트 ${note.id === null ? note.title : labeledId(note.title, note.id)}의 이유를 check_notes로 확인하고`;
  void navigator.clipboard.writeText(`${target} 지금 DevNote 형식에 맞게 고쳐 줘. 내용은 잃지 않게 해 줘.`).then(
    () => reportNotice({ level: "info", text: "AI에게 맡길 문장을 복사했습니다. Claude Code에 붙여 넣으세요." }),
    (cause: unknown) => reportError("복사하지 못했습니다", cause),
  );
}
