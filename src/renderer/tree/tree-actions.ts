import type { PathLengthReport, RestoredTrashItem, TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { askConfirm } from "../shell/confirm-store.js";
import { useSettingsStore } from "../shell/settings-store.js";
import { placeInOrder } from "@shared/vault-model/child-order.js";
import { orderNameOf, parentPathOfNode } from "./drop-intent.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { withObjectParticle } from "../shell/korean.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { useWorkspaceStore, type NoteReveal } from "../shell/workspace-store.js";
import { selectMany, selectOnly } from "./selection.js";
import { useTreeStore } from "./tree-store.js";
import { useNoteClipboard } from "./note-clipboard.js";
import { categoryKey, folderOfIntro, introNoteOf, itemCount, keyOf, noteKey, notesUnder, type TreeItems } from "./tree-model.js";

/** 트리에서 일어나는 Vault 조작. 호출 → 트리 다시 읽기 → 선택 갱신 → 알림 순서를 한 곳에서 지킨다. */

const vault = () => window.devnote.vault;

/** 우클릭 "탐색기에서 보기". macOS 는 Finder */
export const REVEAL_LABEL = navigator.userAgent.includes("Mac") ? "Finder에서 보기" : "탐색기에서 보기";

/** 탐색기를 열어 노트(fileName)나 폴더(null)를 골라 둔 채 보인다 */
export function revealInFileManager(categoryPath: string, fileName: string | null): void {
  vault().reveal(categoryPath, fileName).catch((cause: unknown) => reportError("탐색기를 열지 못했습니다", cause));
}
const store = () => useTreeStore.getState();

const SEVERITY: Record<PathLengthReport["status"], number> = { ok: 0, warn: 1, tooLong: 2 };

/** 여러 보고 중 가장 심한 것. 이동 한 번에 경고는 하나만 띄운다. */
function worstReport(reports: readonly PathLengthReport[]): PathLengthReport | null {
  return reports.reduce<PathLengthReport | null>(
    (worst, report) => (worst === null || SEVERITY[report.status] > SEVERITY[worst.status] ? report : worst),
    null,
  );
}

/** 알림에 쓸 대상 이름. 하나면 따옴표 친 이름, 여럿이면 개수. */
function subjectOf(items: TreeItems): string {
  const count = itemCount(items);
  if (count === 1) return `'${items.notes[0]?.title ?? items.categories[0]?.title ?? ""}'`;
  if (items.categories.length === 0) return `노트 ${count}개`;
  return `항목 ${count}개`;
}

function reportPathLength(report: PathLengthReport): void {
  if (report.status === "ok") return;
  const limit = report.status === "tooLong" ? `제한(${report.limit}자)을 넘습니다` : `제한(${report.limit}자)에 가깝습니다`;
  const text = `경로가 ${report.length}자로 Windows ${limit}. 상위 폴더 이름을 줄이거나 Vault를 더 짧은 경로로 옮기세요.`;
  reportNotice({ level: report.status === "tooLong" ? "error" : "warn", text });
}

export function openNote(note: TreeNoteNode): void {
  useWorkspaceStore.getState().open(note.id);
}

/** 트리에서 그 노트가 보이게 펼치고 골라 둔다. */
export function revealNote(note: TreeNoteNode): void {
  store().reveal(note.categoryPath);
  // 폴더 노트는 트리에 따로 없다. 그 폴더 줄을 골라 둔다
  const folder = folderOfIntro(store().index, note);
  store().setSelection(selectOnly(folder === null ? noteKey(note.categoryPath, note.fileName) : categoryKey(folder.path)));
}

/** 폴더 노트를 만들어 연다(이미 있으면 연다) */
export async function addFolderNote(category: TreeCategoryNode): Promise<void> {
  try {
    await flushAllPendingSaves();
    const reply = await vault().createFolderNote(category.path);
    await store().reload();
    if (!reply.result.ok) {
      reportNotice({ level: "error", text: `폴더 노트를 만들지 못했습니다: ${reply.result.violations[0]?.detail ?? "검증 실패"}` });
      return;
    }
    store().setExpanded(category.path, true);
    store().setSelection(selectOnly(categoryKey(category.path)));
    useWorkspaceStore.getState().open(reply.result.note.id);
  } catch (cause) {
    reportError("폴더 노트를 만들지 못했습니다", cause);
  }
}

/** 폴더 노트를 휴지통으로 보내고 폴더만 남긴다 */
export async function removeFolderNote(category: TreeCategoryNode): Promise<void> {
  try {
    await flushAllPendingSaves();
    const intro = introNoteOf(category);
    if (intro !== null && useWorkspaceStore.getState().openNoteId === intro.id) useWorkspaceStore.getState().close();
    await vault().removeFolderNote(category.path);
    await store().reload();
    reportNotice({ level: "info", text: `'${category.title}' 폴더 노트를 휴지통으로 옮겼습니다` });
  } catch (cause) {
    reportError("폴더 노트를 지우지 못했습니다", cause);
  }
}

/** 트리 밖(검색·팔레트·백링크·다시 열기)에서 노트를 연다. 트리에서도 펼쳐 골라 둔다. reveal 을 주면 그 낱말을 칠해 그 줄로 간다 */
export function revealAndOpenNote(note: TreeNoteNode, reveal?: NoteReveal): void {
  revealNote(note);
  if (reveal === undefined || reveal.needles.length === 0) useWorkspaceStore.getState().open(note.id);
  else useWorkspaceStore.getState().openAt(note.id, reveal);
}

/** 제목을 받기 전 새 노트의 이름. 편집기 제목 칸은 비어 있고 "제목을 입력하세요" 가 보인다. */
export const UNTITLED_NOTE_TITLE = "제목 없음";

/** 새 노트를 만들어 열고, 편집기 제목 칸에서 제목을 받는다. */
export async function createNote(parentPath: string): Promise<void> {
  try {
    const reply = await vault().createNote(parentPath, UNTITLED_NOTE_TITLE);
    await store().reload();
    if (!reply.result.ok) {
      reportNotice({ level: "error", text: `노트를 만들지 못했습니다: ${reply.result.violations[0]?.detail ?? "검증 실패"}` });
      return;
    }
    const note = reply.result.note;
    store().reveal(note.categoryPath);
    store().setSelection(selectOnly(noteKey(note.categoryPath, note.fileName)));
    useWorkspaceStore.getState().openUntitled(note.id);
    if (reply.pathReport.status !== "ok") reportPathLength(reply.pathReport);
  } catch (cause) {
    reportError("노트를 만들지 못했습니다", cause);
  }
}

/** 노트를 복사해 둔다(Ctrl+C). 붙여넣기 전까지는 아무것도 바뀌지 않는다 */
export function copyNotes(notes: readonly TreeNoteNode[]): void {
  if (notes.length === 0) return;
  useNoteClipboard.getState().copy(notes);
  reportNotice({ level: "info", text: notes.length === 1 ? `'${notes[0]?.title ?? ""}' 노트를 복사했습니다` : `노트 ${notes.length}개를 복사했습니다` });
}

/** 복사해 둔 노트를 그 폴더에 붙인다(Ctrl+V). 같은 폴더면 "(사본)". 하나면 붙인 노트를 연다 */
export async function pasteNotes(categoryPath: string): Promise<void> {
  const copied = useNoteClipboard.getState().notes;
  if (copied.length === 0) return;
  try {
    // 편집 중인 내용까지 사본에 들어가게 먼저 저장한다
    await flushAllPendingSaves();
    const pasted: string[] = [];
    for (const note of copied) {
      const reply = await vault().copyNote(note.categoryPath, note.fileName, categoryPath);
      if (!reply.result.ok) {
        reportNotice({ level: "error", text: `노트를 붙여 넣지 못했습니다: ${reply.result.violations[0]?.detail ?? "검증 실패"}` });
        continue;
      }
      pasted.push(noteKey(reply.result.note.categoryPath, reply.result.note.fileName));
      if (reply.pathReport.status !== "ok") reportPathLength(reply.pathReport);
      if (copied.length === 1) useWorkspaceStore.getState().open(reply.result.note.id);
    }
    await store().reload();
    store().reveal(categoryPath);
    if (pasted.length > 0) store().setSelection(selectMany(pasted));
  } catch (cause) {
    reportError("노트를 붙여 넣지 못했습니다", cause);
  }
}

export async function createCategory(parentPath: string, title: string): Promise<void> {
  try {
    const reply = await vault().createCategory(parentPath, title);
    await store().reload();
    store().reveal(parentPath);
    store().setSelection(selectOnly(categoryKey(reply.path)));
    if (reply.pathReport.status === "ok") reportNotice({ level: "info", text: `'${title}' 폴더를 만들었습니다` });
    else reportPathLength(reply.pathReport);
  } catch (cause) {
    reportError("폴더를 만들지 못했습니다", cause);
  }
}

export async function renameNote(note: TreeNoteNode, title: string): Promise<void> {
  try {
    const reply = await vault().renameNote(note.categoryPath, note.fileName, title);
    await store().reload();
    if (!reply.ok) {
      reportNotice({ level: "error", text: `이름을 바꾸지 못했습니다: ${reply.violations[0]?.detail ?? "검증 실패"}` });
      return;
    }
    store().setSelection(selectOnly(noteKey(reply.note.categoryPath, reply.note.fileName)));
  } catch (cause) {
    reportError("이름을 바꾸지 못했습니다", cause);
  }
}

export async function renameCategory(category: TreeCategoryNode, title: string): Promise<void> {
  try {
    await vault().renameCategory(category.path, title);
    await store().reload();
  } catch (cause) {
    reportError("이름을 바꾸지 못했습니다", cause);
  }
}

/**
 * 지우기 전에 물을 말(설계서 7.3절). 여러 항목·노트가 든 폴더는 늘 묻는다.
 * 노트 하나·빈 폴더 하나는 설정 "노트 하나를 지울 때도 묻기" 를 켰을 때만 묻는다
 */
function deleteQuestion(items: TreeItems): string | null {
  const count = itemCount(items);
  const notesInFolders = items.categories.reduce((total, category) => total + notesUnder(category).length, 0);
  if (count === 1 && notesInFolders === 0) {
    return useSettingsStore.getState().app.confirmSingleDelete ? `${withObjectParticle(subjectOf(items))} 휴지통으로 옮길까요?` : null;
  }
  const folder = items.categories[0];
  if (count === 1 && folder !== undefined) return `'${folder.title}' 폴더와 안의 노트 ${notesInFolders}개를 휴지통으로 옮길까요?`;
  return `${withObjectParticle(subjectOf(items))} 휴지통으로 옮길까요?`;
}

/** 마지막으로 지운 묶음. 트리의 Ctrl+Z 가 되살린다 */
let lastTrashed: readonly string[] = [];

/** 노트와 카테고리를 휴지통으로 옮긴다. 열린 노트가 그 안에 있으면 닫는다. 알림의 [되돌리기]·Ctrl+Z 로 되살린다 */
export async function trashItems(items: TreeItems): Promise<void> {
  if (itemCount(items) === 0) return;
  const question = deleteQuestion(items);
  if (question !== null) {
    const confirmed = await askConfirm({ title: question, body: "휴지통에서 30일 동안 되살릴 수 있습니다.", confirmLabel: "휴지통으로 옮기기" });
    if (!confirmed) return;
  }
  const workspace = useWorkspaceStore.getState();
  const trashedIds = new Set([...items.notes, ...items.categories.flatMap(notesUnder)].map((note) => note.id));

  await flushAllPendingSaves();
  if (workspace.openNoteId !== null && trashedIds.has(workspace.openNoteId)) workspace.close();
  const entries: string[] = [];
  try {
    for (const category of items.categories) entries.push((await vault().trashCategory(category.path)).id);
    for (const note of items.notes) entries.push((await vault().trashNote(note.categoryPath, note.fileName)).id);
    await store().reload();
    lastTrashed = entries;
    reportNotice({
      level: "info",
      text: `${withObjectParticle(subjectOf(items))} 휴지통으로 옮겼습니다`,
      action: { label: "되돌리기", run: () => void restoreTrashed(entries) },
    });
  } catch (cause) {
    await store().reload();
    if (entries.length > 0) lastTrashed = entries;
    reportError("휴지통으로 옮기지 못했습니다", cause);
  }
}

/** 휴지통 항목들을 원래 자리로 되살리고 트리에서 고른다 */
export async function restoreTrashed(entryIds: readonly string[]): Promise<void> {
  if (entryIds.length === 0) return;
  if (entryIds === lastTrashed) lastTrashed = [];
  const restored: RestoredTrashItem[] = [];
  try {
    // 지운 순서의 거꾸로 되살려야 순서 자리가 맞는다
    for (const id of [...entryIds].reverse()) restored.push(await vault().restoreTrash(id));
  } catch (cause) {
    reportError("되살리지 못했습니다", cause);
  }
  await store().reload();
  if (restored.length === 0) return;
  const keys = restored.map((item) => (item.kind === "note" ? noteKey(item.categoryPath, item.fileName) : categoryKey(item.path)));
  for (const item of restored) store().reveal(item.kind === "note" ? item.categoryPath : item.path.split("/").slice(0, -1).join("/"));
  store().setSelection(selectMany(keys));
  const movedToRoot = restored.some((item) => item.movedToRoot);
  reportNotice({ level: "info", text: movedToRoot ? "되살렸습니다. 원래 폴더가 없어 맨 위에 두었습니다." : "되살렸습니다" });
}

/** 트리의 Ctrl+Z: 마지막으로 지운 것을 되살린다. 없으면 false */
export function undoLastTrash(): boolean {
  if (lastTrashed.length === 0) return false;
  void restoreTrashed(lastTrashed);
  return true;
}

/**
 * 노트와 카테고리를 대상 카테고리로 옮긴다. 열린 노트는 ID 로 가리키므로 따라간다.
 * 편집 중인 내용을 먼저 저장해 옛 위치에 다시 쓰지 않게 한다.
 */
/**
 * 순서 바꾸기: 항목들을 parentPath 폴더의 anchor 줄 위·아래에 넣는다.
 * 다른 폴더에서 왔으면 먼저 옮기고, 그 폴더의 보이는 순서를 정해 저장한다(_category.json 의 order).
 */
export async function placeItems(items: TreeItems, parentPath: string, anchor: TreeNode, side: "before" | "after"): Promise<void> {
  if (itemCount(items) === 0) return;
  await flushAllPendingSaves();
  // 트리에 보이던 순서를 지킨다
  const position = new Map([...store().index.keys()].map((key, at) => [key, at]));
  const ordered: TreeNode[] = [...items.categories, ...items.notes].sort((a, b) => (position.get(keyOf(a)) ?? 0) - (position.get(keyOf(b)) ?? 0));
  const placed: { readonly name: string; readonly key: string }[] = [];
  const reports: PathLengthReport[] = [];
  let movedAny = false;
  try {
    for (const node of ordered) {
      if (parentPathOfNode(node) === parentPath) {
        placed.push({ name: orderNameOf(node), key: keyOf(node) });
      } else if (node.kind === "category") {
        const moved = await vault().moveCategory(node.path, parentPath);
        reports.push(moved.pathReport);
        movedAny = true;
        placed.push({ name: moved.path.split("/").pop() ?? "", key: categoryKey(moved.path) });
      } else {
        const moved = await vault().moveNote(node.categoryPath, node.fileName, parentPath);
        reports.push(moved.pathReport);
        movedAny = true;
        if (moved.note !== null) placed.push({ name: moved.note.fileName, key: noteKey(moved.note.categoryPath, moved.note.fileName) });
      }
    }
    await store().reload();
    const parent = parentPath === "" ? store().root : store().index.get(categoryKey(parentPath));
    if (parent === null || parent === undefined || parent.kind !== "category") return;
    const order = placeInOrder(
      parent.children.map(orderNameOf),
      placed.map((entry) => entry.name),
      { side, anchor: orderNameOf(anchor) },
    );
    await vault().setChildOrder(parentPath, order);
  } catch (cause) {
    reportError("옮기지 못했습니다", cause);
  }
  await store().reload();
  store().reveal(parentPath);
  if (placed.length > 0) store().setSelection(selectMany(placed.map((entry) => entry.key)));
  const worst = worstReport(reports);
  if (worst !== null && worst.status !== "ok") reportPathLength(worst);
  else if (movedAny) reportNotice({ level: "info", text: `${withObjectParticle(subjectOf(items))} 옮겼습니다` });
}

export async function moveItems(items: TreeItems, targetPath: string): Promise<void> {
  if (itemCount(items) === 0) return;
  const movedKeys: string[] = [];
  const reports: PathLengthReport[] = [];

  await flushAllPendingSaves();
  try {
    for (const category of items.categories) {
      const moved = await vault().moveCategory(category.path, targetPath);
      movedKeys.push(categoryKey(moved.path));
      reports.push(moved.pathReport);
    }
    for (const note of items.notes) {
      const moved = await vault().moveNote(note.categoryPath, note.fileName, targetPath);
      reports.push(moved.pathReport);
      if (moved.note !== null) movedKeys.push(noteKey(moved.note.categoryPath, moved.note.fileName));
    }
  } catch (cause) {
    reportError("옮기지 못했습니다", cause);
  }
  await store().reload();
  store().reveal(targetPath);
  if (movedKeys.length === 0) return;
  store().setSelection(selectMany(movedKeys));

  const worst = worstReport(reports);
  if (worst !== null && worst.status !== "ok") reportPathLength(worst);
  else reportNotice({ level: "info", text: `${withObjectParticle(subjectOf(items))} 옮겼습니다` });
}
