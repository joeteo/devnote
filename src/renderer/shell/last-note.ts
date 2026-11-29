import { selectOnly } from "../tree/selection.js";
import { findNoteById, noteKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { useSettingsStore } from "./settings-store.js";
import { useWorkspaceStore } from "./workspace-store.js";

/**
 * 앱을 열면 이 PC 에서 그 Vault 를 마지막으로 볼 때 열려 있던 노트를 다시 연다(설계서 9.3절).
 * 기억은 이 PC 설정(settings.json)에 Vault 마다 둔다. 노트를 바꿔 열 때마다 적는다. 해제 함수를 돌려준다.
 */
export function followLastNote(vaultRoot: string): () => void {
  let restored = false;

  const restore = (): void => {
    const tree = useTreeStore.getState();
    if (restored || tree.root === null || !useSettingsStore.getState().loaded) return;
    restored = true;
    const noteId = useSettingsStore.getState().app.lastNoteByVault[vaultRoot];
    if (noteId === undefined || useWorkspaceStore.getState().openNoteId !== null) return;
    const note = findNoteById(tree.index, noteId);
    // 지워졌으면 빈 화면 안내를 둔다
    if (note === null) return;
    tree.reveal(note.categoryPath);
    tree.setSelection(selectOnly(noteKey(note.categoryPath, note.fileName)));
    useWorkspaceStore.getState().open(note.id);
  };

  const remember = (noteId: string | null): void => {
    if (noteId === null || !restored) return;
    const current = useSettingsStore.getState().app.lastNoteByVault;
    if (current[vaultRoot] === noteId) return;
    // 지우고 다시 넣어 최근 것이 뒤로 가게 한다(넘치면 앞에서부터 잊는다)
    const { [vaultRoot]: _previous, ...others } = current;
    void useSettingsStore.getState().updateApp({ lastNoteByVault: { ...others, [vaultRoot]: noteId } });
  };

  const stopTree = useTreeStore.subscribe(restore);
  const stopSettings = useSettingsStore.subscribe(restore);
  const stopWorkspace = useWorkspaceStore.subscribe((state, previous) => {
    if (state.openNoteId !== previous.openNoteId) remember(state.openNoteId);
  });
  restore();
  return () => {
    stopTree();
    stopSettings();
    stopWorkspace();
  };
}
