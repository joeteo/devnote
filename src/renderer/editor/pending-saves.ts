/** 열린 편집기들의 미저장 변경. 옮기기 전에 흘려보내고, 창을 닫기 전에 닫아도 되는지 묻는다. */

export interface PendingSave {
  /** 지금까지의 변경을 저장한다. 바깥 변경과 부딪혀 멈춘 동안에는 쓰지 않는다. */
  flush(): Promise<void>;
  /** 창을 닫기 전에 불린다. 필요하면 사용자에게 묻고, 닫지 말아야 하면 false. */
  prepareToClose(): Promise<boolean>;
}

const editors = new Set<PendingSave>();

export function registerPendingSave(editor: PendingSave): () => void {
  editors.add(editor);
  return () => editors.delete(editor);
}

export async function flushAllPendingSaves(): Promise<void> {
  await Promise.allSettled([...editors].map((editor) => editor.flush()));
}

/** 하나라도 취소하면 false. 묻는 창이 겹치지 않게 차례로 묻는다. */
export async function prepareAllToClose(): Promise<boolean> {
  for (const editor of editors) {
    if (!(await editor.prepareToClose())) return false;
  }
  return true;
}
