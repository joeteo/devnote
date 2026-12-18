import { prepareAllToClose } from "../editor/pending-saves.js";
import { shellText } from "./messages/index.js";
import { reportError } from "./notice-store.js";
import { showLatestWhatsNew } from "./whats-new-store.js";

/** 노트 창이 설정 창의 맡김을 받는다. 편집 중인 노트가 이 창에 있어 저장을 거쳐야 하는 일이다. 해제 함수를 돌려준다 */
export function followNoteWindowRequests(): () => void {
  return window.devnote.app.onNoteWindowRequest((request) => {
    if (request.kind === "showWhatsNew") void showLatestWhatsNew();
    else void switchVault(request.folder);
  });
}

/** 열린 노트의 저장할 것을 먼저 흘려보내고 Vault 를 바꾼다. main 이 창을 다시 읽는다 */
async function switchVault(folder: string): Promise<void> {
  try {
    if (!(await prepareAllToClose())) return;
    await window.devnote.app.switchVault(folder);
  } catch (cause) {
    reportError(shellText().couldNotOpenVault, cause);
  }
}
