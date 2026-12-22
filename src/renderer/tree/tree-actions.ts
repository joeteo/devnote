import type { MoveCategoryReply, PathLengthReport, RestoredTrashItem, TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import { askConfirm } from "../shell/confirm-store.js";
import { useSettingsStore } from "../shell/settings-store.js";
import { placeInOrder } from "@shared/vault-model/child-order.js";
import { rebaseCategoryPath } from "@shared/vault-model/paths.js";
import { orderNameOf, parentPathOfNode } from "./drop-intent.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { useWorkspaceStore, type NoteReveal, type SplitDirection } from "../shell/workspace-store.js";
import { followFolderPaths, recordFolderPathChange } from "./folder-path-changes.js";
import { mapSelection, pruneSelection, selectMany, selectOnly } from "./selection.js";
import { useTreeStore } from "./tree-store.js";
import { useNoteClipboard } from "./note-clipboard.js";
import { categoryKey, findNoteById, folderOfIntro, introNoteOf, isWithin, itemCount, keyOf, noteKey, notesUnder, parentPathOf, rebaseKey, type TreeItems } from "./tree-model.js";
import { recordTreeUndo, undoTreeStep, type TreeUndoStep } from "./tree-undo.js";
import { treeText, type TreeSubject } from "./messages/index.js";
import { sortedChildOrder, type TreeSort } from "./tree-sort.js";
import { activeLocale } from "@shared/i18n/index.js";

/** 트리에서 일어나는 Vault 조작. 호출 → 트리 다시 읽기 → 선택 갱신 → 알림 순서를 한 곳에서 지킨다. */

const vault = () => window.devnote.vault;

/** 탐색기를 열어 노트(fileName)나 폴더(null)를 골라 둔 채 보인다 */
export function revealInFileManager(categoryPath: string, fileName: string | null): void {
  vault().reveal(categoryPath, fileName).catch((cause: unknown) => reportError(treeText().revealFailed, cause));
}
const store = () => useTreeStore.getState();

/** 지금 트리의 그 폴더(맨 위는 ""). 없으면 null */
function categoryAt(path: string): TreeCategoryNode | null {
  const node = path === "" ? store().root : store().index.get(categoryKey(path));
  return node?.kind === "category" ? node : null;
}

/** 그 폴더의 지금 보이는 순서(폴더명·노트 파일명). 옮기기·정렬을 되돌릴 때 이 순서로 다시 쓴다 */
function childOrderOf(path: string): readonly string[] {
  return categoryAt(path)?.children.map(orderNameOf) ?? [];
}

/** 열려 있으면 닫는다. 휴지통으로 보내기 전에 부른다 */
function closeIfOpen(noteIds: ReadonlySet<string>): void {
  useWorkspaceStore.getState().closeNotes(noteIds);
}

/** 되돌리기: 만든 노트들을 휴지통으로 보낸다. 하나도 남아 있지 않으면 false */
async function trashCreatedNotes(noteIds: readonly string[]): Promise<boolean> {
  await flushAllPendingSaves();
  await store().reload();
  const notes = noteIds.map((id) => findNoteById(store().index, id)).filter((note): note is TreeNoteNode => note !== null);
  if (notes.length === 0) return false;
  closeIfOpen(new Set(noteIds));
  for (const note of notes) await vault().trashNote(note.categoryPath, note.fileName);
  await store().reload();
  return true;
}

const SEVERITY: Record<PathLengthReport["status"], number> = { ok: 0, warn: 1, tooLong: 2 };

/** 여러 보고 중 가장 심한 것. 이동 한 번에 경고는 하나만 띄운다. */
function worstReport(reports: readonly PathLengthReport[]): PathLengthReport | null {
  return reports.reduce<PathLengthReport | null>(
    (worst, report) => (worst === null || SEVERITY[report.status] > SEVERITY[worst.status] ? report : worst),
    null,
  );
}

/** 알림·확인 창에 쓸 대상. 하나면 이름, 여럿이면 폴더·노트 개수. 폴더 안 노트는 하위 폴더까지 센다 */
function subjectOf(items: TreeItems): TreeSubject {
  const notesInFolders = items.categories.reduce((total, category) => total + notesUnder(category).length, 0);
  const note = items.notes[0];
  const folder = items.categories[0];
  if (itemCount(items) === 1 && note !== undefined) return { kind: "note", title: note.title };
  if (itemCount(items) === 1 && folder !== undefined) return { kind: "folder", title: folder.title, notesInside: notesInFolders };
  return { kind: "many", folders: items.categories.length, notesInFolders, notes: items.notes.length };
}

function reportPathLength(report: PathLengthReport): void {
  if (report.status === "ok") return;
  const text = treeText();
  const message = report.status === "tooLong" ? text.pathTooLong(report.length, report.limit) : text.pathNearLimit(report.length, report.limit);
  reportNotice({ level: report.status === "tooLong" ? "error" : "warn", text: message });
}

export function openNote(note: TreeNoteNode): void {
  useWorkspaceStore.getState().open(note.id);
}

/** 반대쪽 칸에 연다(우측·하단 분할로 열기) */
export function openNoteBeside(note: TreeNoteNode, direction: SplitDirection): void {
  useWorkspaceStore.getState().openBeside(note.id, direction);
}

/** 두 노트를 나란히 연다. first 가 왼쪽(위) */
export function openNotePair(first: TreeNoteNode, second: TreeNoteNode, direction: SplitDirection): void {
  useWorkspaceStore.getState().openPair(first.id, second.id, direction);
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
  const text = treeText();
  try {
    await flushAllPendingSaves();
    const reply = await vault().createFolderNote(category.path);
    await store().reload();
    if (!reply.result.ok) {
      reportNotice({ level: "error", text: `${text.createFolderNoteFailed}: ${reply.result.violations[0]?.detail ?? text.validationFailed}` });
      return;
    }
    store().setExpanded(category.path, true);
    store().setSelection(selectOnly(categoryKey(category.path)));
    useWorkspaceStore.getState().open(reply.result.note.id);
    if (category.introNoteId === null) {
      const follow = followFolderPaths();
      const noteId = reply.result.note.id;
      recordTreeUndo({
        kind: "addFolderNote",
        undo: async () => {
          await flushAllPendingSaves();
          await store().reload();
          const path = follow(category.path);
          if (categoryAt(path)?.introNoteId !== noteId) return false;
          closeIfOpen(new Set([noteId]));
          await vault().removeFolderNote(path);
          await store().reload();
          return true;
        },
      });
    }
  } catch (cause) {
    reportError(text.createFolderNoteFailed, cause);
  }
}

/** 폴더 노트를 휴지통으로 보내고 폴더만 남긴다 */
export async function removeFolderNote(category: TreeCategoryNode): Promise<void> {
  const text = treeText();
  try {
    await flushAllPendingSaves();
    const intro = introNoteOf(category);
    if (intro !== null) useWorkspaceStore.getState().closeNotes(new Set([intro.id]));
    const entry = await vault().removeFolderNote(category.path);
    await store().reload();
    reportNotice({ level: "info", text: text.folderNoteTrashed(category.title) });
    // 휴지통에서 되살리면 다시 폴더 노트가 된다
    if (entry !== null) recordTreeUndo({ kind: "removeFolderNote", undo: () => restoreSilently(entry.id) });
  } catch (cause) {
    reportError(text.removeFolderNoteFailed, cause);
  }
}

/** 폴더 바로 아래 항목을 한 번 줄 세워 순서 목록에 저장한다(맨 위는 ""). 정렬한 폴더는 펼쳐 결과를 보인다 */
export async function sortCategory(categoryPath: string, sort: TreeSort): Promise<void> {
  const category = categoryPath === "" ? store().root : store().index.get(categoryKey(categoryPath));
  if (category === null || category === undefined || category.kind !== "category") return;
  const before = category.children.map(orderNameOf);
  const order = sortedChildOrder(category, sort, activeLocale());
  if (order.join("/") === before.join("/")) {
    if (categoryPath !== "") store().setExpanded(categoryPath, true);
    return;
  }
  try {
    await vault().setChildOrder(categoryPath, order);
    await store().reload();
    if (categoryPath !== "") store().setExpanded(categoryPath, true);
    const follow = followFolderPaths();
    recordTreeUndo({ kind: "sort", undo: () => restoreOrders(followOrders(follow, new Map([[categoryPath, before]]))) });
  } catch (cause) {
    reportError(treeText().sortFailed, cause);
  }
}

/** 트리 밖(검색·팔레트·백링크·다시 열기)에서 노트를 연다. 트리에서도 펼쳐 골라 둔다. reveal 을 주면 그 낱말을 칠해 그 줄로 간다 */
export function revealAndOpenNote(note: TreeNoteNode, reveal?: NoteReveal): void {
  revealNote(note);
  if (reveal === undefined || (reveal.kind === "matches" && reveal.needles.length === 0)) useWorkspaceStore.getState().open(note.id);
  else useWorkspaceStore.getState().openAt(note.id, reveal);
}

/** 새 노트를 만들어 열고, 편집기 제목 칸에서 제목을 받는다. 그 전까지 이름은 "제목 없음" 이다. */
export async function createNote(parentPath: string): Promise<void> {
  const text = treeText();
  try {
    const reply = await vault().createNote(parentPath, text.untitledNote);
    await store().reload();
    if (!reply.result.ok) {
      reportNotice({ level: "error", text: `${text.createNoteFailed}: ${reply.result.violations[0]?.detail ?? text.validationFailed}` });
      return;
    }
    const note = reply.result.note;
    store().reveal(note.categoryPath);
    store().setSelection(selectOnly(noteKey(note.categoryPath, note.fileName)));
    useWorkspaceStore.getState().openUntitled(note.id);
    if (reply.pathReport.status !== "ok") reportPathLength(reply.pathReport);
    recordTreeUndo({ kind: "createNote", undo: () => trashCreatedNotes([note.id]) });
  } catch (cause) {
    reportError(text.createNoteFailed, cause);
  }
}

/** 노트를 복사해 둔다(Ctrl+C). 붙여넣기 전까지는 아무것도 바뀌지 않는다 */
export function copyNotes(notes: readonly TreeNoteNode[]): void {
  if (notes.length === 0) return;
  useNoteClipboard.getState().copy(notes);
  const text = treeText();
  reportNotice({ level: "info", text: notes.length === 1 ? text.noteCopied(notes[0]?.title ?? "") : text.notesCopied(notes.length) });
}

/** 복사해 둔 노트를 그 폴더에 붙인다(Ctrl+V). 같은 폴더면 "(사본)". 하나면 붙인 노트를 연다 */
export async function pasteNotes(categoryPath: string): Promise<void> {
  const copied = useNoteClipboard.getState().notes;
  if (copied.length === 0) return;
  const text = treeText();
  const pastedIds: string[] = [];
  try {
    // 편집 중인 내용까지 사본에 들어가게 먼저 저장한다
    await flushAllPendingSaves();
    const pasted: string[] = [];
    for (const note of copied) {
      const reply = await vault().copyNote(note.categoryPath, note.fileName, categoryPath);
      if (!reply.result.ok) {
        reportNotice({ level: "error", text: `${text.pasteFailed}: ${reply.result.violations[0]?.detail ?? text.validationFailed}` });
        continue;
      }
      pasted.push(noteKey(reply.result.note.categoryPath, reply.result.note.fileName));
      pastedIds.push(reply.result.note.id);
      if (reply.pathReport.status !== "ok") reportPathLength(reply.pathReport);
      if (copied.length === 1) useWorkspaceStore.getState().open(reply.result.note.id);
    }
    await store().reload();
    store().reveal(categoryPath);
    if (pasted.length > 0) store().setSelection(selectMany(pasted));
  } catch (cause) {
    reportError(text.pasteFailed, cause);
  }
  if (pastedIds.length > 0) recordTreeUndo({ kind: "paste", undo: () => trashCreatedNotes(pastedIds) });
}

export async function createCategory(parentPath: string, title: string): Promise<void> {
  const text = treeText();
  try {
    const reply = await vault().createCategory(parentPath, title);
    await store().reload();
    store().reveal(parentPath);
    store().setSelection(selectOnly(categoryKey(reply.path)));
    if (reply.pathReport.status === "ok") reportNotice({ level: "info", text: text.folderCreated(title) });
    else reportPathLength(reply.pathReport);
    const follow = followFolderPaths();
    recordTreeUndo({
      kind: "createFolder",
      undo: async () => {
        await flushAllPendingSaves();
        await store().reload();
        const path = follow(reply.path);
        const created = categoryAt(path);
        if (created === null) return false;
        closeIfOpen(new Set(notesUnder(created).map((note) => note.id)));
        await vault().trashCategory(path);
        await store().reload();
        return true;
      },
    });
  } catch (cause) {
    reportError(text.createFolderFailed, cause);
  }
}

/** 쌓을 되돌리기. 트리에서 바꾼 이름만 트리 Ctrl+Z 로 되돌린다(편집기 제목 칸은 트리 작업이 아니다) */
interface RenameOptions {
  readonly undoable: boolean;
}

export async function renameNote(note: TreeNoteNode, title: string, { undoable }: RenameOptions = { undoable: false }): Promise<void> {
  const text = treeText();
  try {
    const reply = await vault().renameNote(note.categoryPath, note.fileName, title);
    await store().reload();
    if (!reply.ok) {
      reportNotice({ level: "error", text: `${text.renameFailed}: ${reply.violations[0]?.detail ?? text.validationFailed}` });
      return;
    }
    store().setSelection(selectOnly(noteKey(reply.note.categoryPath, reply.note.fileName)));
    const noteId = reply.note.id;
    const oldTitle = note.title;
    if (undoable) recordTreeUndo({
      kind: "rename",
      undo: async () => {
        await flushAllPendingSaves();
        await store().reload();
        const current = findNoteById(store().index, noteId);
        if (current === null) return false;
        const back = await vault().renameNote(current.categoryPath, current.fileName, oldTitle);
        await store().reload();
        if (back.ok) store().setSelection(selectOnly(noteKey(back.note.categoryPath, back.note.fileName)));
        return back.ok;
      },
    });
  } catch (cause) {
    reportError(text.renameFailed, cause);
  }
}

/** 폴더 이름을 바꾸고 옛 경로를 들고 있던 화면 상태(펼침·선택·복사해 둔 노트·되돌리기)를 새 경로로 옮긴다 */
async function renameFolderAt(path: string, title: string): Promise<MoveCategoryReply> {
  const selectionBefore = store().selection;
  const renamed = await vault().renameCategory(path, title);
  recordFolderPathChange(path, renamed.path);
  useNoteClipboard.getState().rebase(path, renamed.path);
  // 기다리는 사이 트리가 새로 읽히면 옛 경로의 선택이 지워진다. 그때는 바꾸기 전 선택을 쓴다
  const current = store().selection.keys.size === 0 ? selectionBefore : store().selection;
  const selection = mapSelection(current, (key) => rebaseKey(key, path, renamed.path));
  // 트리를 다시 읽는 사이 접혀 보이지 않게 새 경로를 먼저 더하고, 옛 경로는 읽은 뒤에 뺀다
  const expanded = [...store().expanded].map((folder) => rebaseCategoryPath(folder, path, renamed.path));
  store().setExpandedFolders([...store().expanded, ...expanded]);
  await store().reload();
  store().setExpandedFolders(expanded);
  store().setSelection(pruneSelection(selection, (key) => store().index.has(key)));
  return renamed;
}

export async function renameCategory(category: TreeCategoryNode, title: string, { undoable }: RenameOptions = { undoable: false }): Promise<void> {
  try {
    // 폴더 경로가 바뀐다. 안의 노트를 편집 중이면 옛 위치에 쓰지 않게 먼저 저장한다
    await flushAllPendingSaves();
    const renamed = await renameFolderAt(category.path, title);
    if (renamed.pathReport.status !== "ok") reportPathLength(renamed.pathReport);
    const oldTitle = category.title;
    const follow = followFolderPaths();
    if (undoable) recordTreeUndo({
      kind: "rename",
      undo: async () => {
        await flushAllPendingSaves();
        await store().reload();
        const path = follow(renamed.path);
        if (categoryAt(path) === null) return false;
        await renameFolderAt(path, oldTitle);
        return true;
      },
    });
  } catch (cause) {
    reportError(treeText().renameFailed, cause);
  }
}

/**
 * 지우기 전에 물을 말(설계서 7.3절). 여러 항목·노트가 든 폴더는 늘 묻는다.
 * 노트 하나·빈 폴더 하나는 설정 "노트 하나를 지울 때도 묻기" 를 켰을 때만 묻는다
 */
function deleteQuestion(items: TreeItems): string | null {
  const text = treeText();
  const subject = subjectOf(items);
  // 노트 하나·빈 폴더 하나는 설정을 따르고, 노트를 여럿 지우게 되면 늘 묻는다
  const single = subject.kind === "note" || (subject.kind === "folder" && subject.notesInside === 0);
  if (single && !useSettingsStore.getState().app.confirmSingleDelete) return null;
  return text.trashQuestion(subject);
}

/** 노트와 카테고리를 휴지통으로 옮긴다. 열린 노트가 그 안에 있으면 닫는다. 알림의 [되돌리기]·Ctrl+Z 로 되살린다 */
export async function trashItems(items: TreeItems): Promise<void> {
  if (itemCount(items) === 0) return;
  const text = treeText();
  const question = deleteQuestion(items);
  if (question !== null) {
    const confirmed = await askConfirm({ title: question, body: text.trashConfirmBody, confirmLabel: text.trashConfirm });
    if (!confirmed) return;
  }
  const trashedIds = new Set([...items.notes, ...items.categories.flatMap(notesUnder)].map((note) => note.id));

  await flushAllPendingSaves();
  useWorkspaceStore.getState().closeNotes(trashedIds);
  const entries: string[] = [];
  try {
    for (const category of items.categories) entries.push((await vault().trashCategory(category.path)).id);
    for (const note of items.notes) entries.push((await vault().trashNote(note.categoryPath, note.fileName)).id);
    await store().reload();
    const step: TreeUndoStep = { kind: "trash", undo: () => restoreTrashed(entries) };
    recordTreeUndo(step);
    reportNotice({
      level: "info",
      text: text.trashed(subjectOf(items)),
      action: { label: text.undo, run: () => undoTreeStep(step) },
    });
  } catch (cause) {
    await store().reload();
    if (entries.length > 0) recordTreeUndo({ kind: "trash", undo: () => restoreTrashed(entries) });
    reportError(text.trashFailed, cause);
  }
}

/** 휴지통 항목들을 원래 자리로 되살리고 트리에서 고른다. 하나도 되살리지 못했으면 false */
export async function restoreTrashed(entryIds: readonly string[]): Promise<boolean> {
  if (entryIds.length === 0) return false;
  const text = treeText();
  const restored: RestoredTrashItem[] = [];
  try {
    // 지운 순서의 거꾸로 되살려야 순서 자리가 맞는다
    for (const id of [...entryIds].reverse()) restored.push(await vault().restoreTrash(id));
  } catch (cause) {
    reportError(text.restoreFailed, cause);
  }
  await store().reload();
  if (restored.length === 0) return false;
  const keys = restored.map((item) => (item.kind === "note" ? noteKey(item.categoryPath, item.fileName) : categoryKey(item.path)));
  for (const item of restored) store().reveal(item.kind === "note" ? item.categoryPath : item.path.split("/").slice(0, -1).join("/"));
  store().setSelection(selectMany(keys));
  const movedToRoot = restored.some((item) => item.movedToRoot);
  reportNotice({ level: "info", text: movedToRoot ? text.restoredToTop : text.restored });
  return true;
}

/** 되돌리기: 휴지통 항목 하나를 알림 없이 되살린다(되돌리기 알림이 대신한다). 휴지통에 없으면 false */
async function restoreSilently(entryId: string): Promise<boolean> {
  const entries = await vault().trashEntries();
  if (!entries.some((entry) => entry.id === entryId)) return false;
  await vault().restoreTrash(entryId);
  await store().reload();
  return true;
}

/** 되돌리기: 폴더들의 순서를 그때 순서로 다시 쓴다. 폴더가 없어졌으면 false */
async function restoreOrders(orders: ReadonlyMap<string, readonly string[]>): Promise<boolean> {
  await store().reload();
  if ([...orders.keys()].some((path) => categoryAt(path) === null)) return false;
  for (const [path, order] of orders) await vault().setChildOrder(path, order);
  await store().reload();
  return true;
}

/** 폴더들의 순서를 그 뒤에 바뀐 폴더 이름에 맞춘다 */
function followOrders(follow: (path: string) => string, orders: ReadonlyMap<string, readonly string[]>): Map<string, readonly string[]> {
  return new Map([...orders].map(([path, order]) => [follow(path), order.map((name) => followName(follow, path, name))]));
}

function followName(follow: (path: string) => string, parentPath: string, name: string): string {
  return follow(parentPath === "" ? name : `${parentPath}/${name}`).split("/").pop() ?? name;
}

/** 옮긴 기록을 그 뒤에 바뀐 폴더 이름에 맞춘다 */
function followMove(follow: (path: string) => string, record: MoveRecord): MoveRecord {
  return {
    orders: followOrders(follow, record.orders),
    notes: record.notes.map((moved) => ({ ...moved, fromPath: follow(moved.fromPath) })),
    categories: record.categories.map((moved) => ({ fromPath: follow(moved.fromPath), name: followName(follow, moved.fromPath, moved.name), movedPath: follow(moved.movedPath) })),
  };
}

/** 옮기기 전 모습. 옮긴 것을 원래 폴더로 되돌리고 관련 폴더 순서를 그때 것으로 다시 쓴다 */
interface MoveRecord {
  /** 원래 폴더 → 그때 순서. 옮겨 간 폴더의 순서도 함께 둔다 */
  readonly orders: Map<string, readonly string[]>;
  readonly notes: { readonly id: string; readonly fromPath: string; readonly name: string }[];
  readonly categories: { readonly fromPath: string; readonly name: string; readonly movedPath: string }[];
}

function startMoveRecord(items: TreeItems, targetPath: string): MoveRecord {
  const parents = [targetPath, ...items.notes.map((note) => note.categoryPath), ...items.categories.map((category) => parentPathOf(category.path))];
  return { orders: new Map(parents.map((path) => [path, childOrderOf(path)])), notes: [], categories: [] };
}

/** 되돌리기: 옮긴 것을 원래 폴더로 보내고 순서를 되살린다. 하나라도 찾지 못하면 아무것도 바꾸지 않고 false */
async function undoMove(record: MoveRecord): Promise<boolean> {
  await flushAllPendingSaves();
  await store().reload();
  const notes = record.notes.map((moved) => ({ moved, node: findNoteById(store().index, moved.id) }));
  if (notes.some((entry) => entry.node === null)) return false;
  if (record.categories.some((moved) => categoryAt(moved.movedPath) === null || isWithin(moved.fromPath, moved.movedPath))) return false;
  if ([...record.orders.keys()].some((path) => categoryAt(path) === null)) return false;

  // 돌아간 자리에 같은 이름이 생겼으면 앱이 이름을 바꿔 둔다. 그때 순서의 이름도 그것으로 바꿔 쓴다
  const renamed = new Map<string, string>();
  const keys: string[] = [];
  for (const moved of [...record.categories].reverse()) {
    const back = await vault().moveCategory(moved.movedPath, moved.fromPath);
    renamed.set(`${moved.fromPath}\n${moved.name}`, back.path.split("/").pop() ?? moved.name);
    keys.push(categoryKey(back.path));
  }
  for (const { moved, node } of notes) {
    if (node === null) continue;
    if (node.categoryPath === moved.fromPath) {
      keys.push(noteKey(node.categoryPath, node.fileName));
      continue;
    }
    const back = await vault().moveNote(node.categoryPath, node.fileName, moved.fromPath);
    if (back.note === null) continue;
    renamed.set(`${moved.fromPath}\n${moved.name}`, back.note.fileName);
    keys.push(noteKey(back.note.categoryPath, back.note.fileName));
  }
  for (const [path, order] of record.orders) {
    await vault().setChildOrder(path, order.map((name) => renamed.get(`${path}\n${name}`) ?? name));
  }
  await store().reload();
  for (const path of record.orders.keys()) store().reveal(path);
  if (keys.length > 0) store().setSelection(selectMany(keys));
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
  const text = treeText();
  await flushAllPendingSaves();
  // 트리에 보이던 순서를 지킨다
  const position = new Map([...store().index.keys()].map((key, at) => [key, at]));
  const ordered: TreeNode[] = [...items.categories, ...items.notes].sort((a, b) => (position.get(keyOf(a)) ?? 0) - (position.get(keyOf(b)) ?? 0));
  const placed: { readonly name: string; readonly key: string }[] = [];
  const reports: PathLengthReport[] = [];
  const record = startMoveRecord(items, parentPath);
  let movedAny = false;
  try {
    for (const node of ordered) {
      if (parentPathOfNode(node) === parentPath) {
        placed.push({ name: orderNameOf(node), key: keyOf(node) });
      } else if (node.kind === "category") {
        const moved = await vault().moveCategory(node.path, parentPath);
        reports.push(moved.pathReport);
        movedAny = true;
        record.categories.push({ fromPath: parentPathOf(node.path), name: orderNameOf(node), movedPath: moved.path });
        placed.push({ name: moved.path.split("/").pop() ?? "", key: categoryKey(moved.path) });
      } else {
        const moved = await vault().moveNote(node.categoryPath, node.fileName, parentPath);
        reports.push(moved.pathReport);
        movedAny = true;
        record.notes.push({ id: node.id, fromPath: node.categoryPath, name: node.fileName });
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
    reportError(text.moveFailed, cause);
  }
  const follow = followFolderPaths();
  if (placed.length > 0) recordTreeUndo({ kind: "move", undo: () => undoMove(followMove(follow, record)) });
  await store().reload();
  store().reveal(parentPath);
  if (placed.length > 0) store().setSelection(selectMany(placed.map((entry) => entry.key)));
  const worst = worstReport(reports);
  if (worst !== null && worst.status !== "ok") reportPathLength(worst);
  else if (movedAny) reportNotice({ level: "info", text: text.moved(subjectOf(items)) });
}

export async function moveItems(items: TreeItems, targetPath: string): Promise<void> {
  if (itemCount(items) === 0) return;
  const text = treeText();
  const movedKeys: string[] = [];
  const reports: PathLengthReport[] = [];
  const record = startMoveRecord(items, targetPath);

  await flushAllPendingSaves();
  try {
    for (const category of items.categories) {
      const moved = await vault().moveCategory(category.path, targetPath);
      movedKeys.push(categoryKey(moved.path));
      reports.push(moved.pathReport);
      record.categories.push({ fromPath: parentPathOf(category.path), name: orderNameOf(category), movedPath: moved.path });
    }
    for (const note of items.notes) {
      const moved = await vault().moveNote(note.categoryPath, note.fileName, targetPath);
      reports.push(moved.pathReport);
      record.notes.push({ id: note.id, fromPath: note.categoryPath, name: note.fileName });
      if (moved.note !== null) movedKeys.push(noteKey(moved.note.categoryPath, moved.note.fileName));
    }
  } catch (cause) {
    reportError(text.moveFailed, cause);
  }
  const follow = followFolderPaths();
  if (record.notes.length + record.categories.length > 0) recordTreeUndo({ kind: "move", undo: () => undoMove(followMove(follow, record)) });
  await store().reload();
  store().reveal(targetPath);
  if (movedKeys.length === 0) return;
  store().setSelection(selectMany(movedKeys));

  const worst = worstReport(reports);
  if (worst !== null && worst.status !== "ok") reportPathLength(worst);
  else reportNotice({ level: "info", text: text.moved(subjectOf(items)) });
}
