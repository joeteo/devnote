import type { PathLengthReport, TreeCategoryNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { selectMany, selectOnly } from "./selection.js";
import { useTreeStore } from "./tree-store.js";
import { categoryKey, noteKey } from "./tree-model.js";

/** 트리에서 일어나는 Vault 조작. 호출 → 트리 다시 읽기 → 선택 갱신 → 알림 순서를 한 곳에서 지킨다. */

const vault = () => window.devnote.vault;
const store = () => useTreeStore.getState();

function reportPathLength(report: PathLengthReport): void {
  if (report.status === "ok") return;
  const text = `경로가 ${report.length}자다. Windows 한계는 ${report.limit}자다. 상위 카테고리 이름을 줄이거나 Vault 를 짧은 경로로 옮긴다.`;
  reportNotice({ level: report.status === "tooLong" ? "error" : "warn", text });
}

export function openNote(note: TreeNoteNode): void {
  useWorkspaceStore.getState().open(note.id);
}

export async function createNote(parentPath: string, title: string): Promise<void> {
  try {
    const reply = await vault().createNote(parentPath, title);
    await store().reload();
    if (!reply.result.ok) {
      reportNotice({ level: "error", text: `노트를 만들지 못했다: ${reply.result.violations[0]?.detail ?? "검증 실패"}` });
      return;
    }
    const note = reply.result.note;
    store().reveal(note.categoryPath);
    store().setSelection(selectOnly(noteKey(note.categoryPath, note.fileName)));
    useWorkspaceStore.getState().open(note.id);
    if (reply.pathReport.status === "ok") reportNotice({ level: "info", text: `노트를 만들었다: ${note.title}` });
    else reportPathLength(reply.pathReport);
  } catch (cause) {
    reportError("노트를 만들지 못했다", cause);
  }
}

export async function createCategory(parentPath: string, title: string): Promise<void> {
  try {
    const path = await vault().createCategory(parentPath, title);
    await store().reload();
    store().reveal(parentPath);
    store().setSelection(selectOnly(categoryKey(path)));
    reportNotice({ level: "info", text: `카테고리를 만들었다: ${title}` });
  } catch (cause) {
    reportError("카테고리를 만들지 못했다", cause);
  }
}

export async function renameNote(note: TreeNoteNode, title: string): Promise<void> {
  try {
    const reply = await vault().renameNote(note.categoryPath, note.fileName, title);
    await store().reload();
    if (!reply.ok) {
      reportNotice({ level: "error", text: `이름을 바꾸지 못했다: ${reply.violations[0]?.detail ?? "검증 실패"}` });
      return;
    }
    store().setSelection(selectOnly(noteKey(reply.note.categoryPath, reply.note.fileName)));
  } catch (cause) {
    reportError("이름을 바꾸지 못했다", cause);
  }
}

export async function renameCategory(category: TreeCategoryNode, title: string): Promise<void> {
  try {
    await vault().renameCategory(category.path, title);
    await store().reload();
  } catch (cause) {
    reportError("이름을 바꾸지 못했다", cause);
  }
}

export async function trashNotes(notes: readonly TreeNoteNode[]): Promise<void> {
  if (notes.length === 0) return;
  const workspace = useWorkspaceStore.getState();
  try {
    for (const note of notes) {
      await vault().trashNote(note.categoryPath, note.fileName);
      if (workspace.openNoteId === note.id) workspace.close();
    }
    await store().reload();
    const subject = notes.length === 1 ? notes[0]?.title : `노트 ${notes.length}개`;
    reportNotice({ level: "info", text: `휴지통으로 옮겼다: ${subject}` });
  } catch (cause) {
    await store().reload();
    reportError("휴지통으로 옮기지 못했다", cause);
  }
}

export async function moveNotes(notes: readonly TreeNoteNode[], targetPath: string): Promise<void> {
  if (notes.length === 0) return;
  const movedKeys: string[] = [];
  try {
    for (const note of notes) {
      const moved = await vault().moveNote(note.categoryPath, note.fileName, targetPath);
      if (moved !== null) movedKeys.push(noteKey(moved.categoryPath, moved.fileName));
    }
  } catch (cause) {
    reportError("노트를 옮기지 못했다", cause);
  }
  await store().reload();
  store().reveal(targetPath);
  if (movedKeys.length === 0) return;
  store().setSelection(selectMany(movedKeys));
  const subject = movedKeys.length === 1 ? notes[0]?.title : `노트 ${movedKeys.length}개`;
  reportNotice({ level: "info", text: `옮겼다: ${subject}` });
}
