import { create } from "zustand";
import { RELEASES_URL } from "@shared/app-links.js";
import type { VersionNotes } from "@shared/release-notes.js";
import { shellText } from "./messages/index.js";
import { reportError } from "./notice-store.js";
import { useWorkspaceStore } from "./workspace-store.js";

interface WhatsNewState {
  /** 오른쪽 패널에 보이는 지금 버전의 노트. null 이면 목차를 보인다 */
  readonly notes: VersionNotes | null;
  show(notes: VersionNotes): void;
  hide(): void;
}

/** 업데이트 뒤 새 기능 안내(설계서 13.1절). 패널을 접어 두었어도 이때만 펼쳐 보이고, 닫으면 원래대로 돌아간다 */
export const useWhatsNewStore = create<WhatsNewState>()((set) => ({
  notes: null,
  show: (notes) => set({ notes }),
  hide: () => set({ notes: null }),
}));

/**
 * 지난 노트를 다시 연 뒤에 부른다. 업데이트 뒤 첫 실행이면 새 기능을 띄우고, 그 뒤로 다른 노트를 열면 닫는다.
 * 본문을 누르는 것으로는 닫지 않는다 — 습관처럼 본문을 눌러 읽기 전에 사라지지 않게
 */
export function followWhatsNew(): () => void {
  let stopped = false;
  void window.devnote.app.takeWhatsNew().then((notes) => {
    if (!stopped && notes !== null) useWhatsNewStore.getState().show(notes);
  });
  const stopWorkspace = useWorkspaceStore.subscribe((state, previous) => {
    if (state.openNoteId !== previous.openNoteId) useWhatsNewStore.getState().hide();
  });
  return () => {
    stopped = true;
    stopWorkspace();
  };
}

/** 지금 버전의 새 기능을 다시 본다. 앱에 지금 버전의 노트가 없으면 릴리스 페이지를 연다 */
export async function showLatestWhatsNew(): Promise<void> {
  try {
    const notes = await window.devnote.app.currentReleaseNotes();
    if (notes !== null) useWhatsNewStore.getState().show(notes);
    else await window.devnote.app.openExternal(RELEASES_URL);
  } catch (cause) {
    reportError(shellText().couldNotShowWhatsNew, cause);
  }
}
