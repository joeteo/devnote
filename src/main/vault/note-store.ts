import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import {
  asNewDocument,
  createEmptyDocument,
  normalizeDocument,
  readDocumentMeta,
  withTitle,
  type Violation,
} from "@shared/schema/index.js";
import { createDiagramId, createNoteId, fileLinkHref, imageSourceOf, toSafeSegment, type NoteId } from "@shared/vault-model/index.js";
import {
  categoryDirectory,
  isNoteFileName,
  noteFile,
  noteFileNameOf,
  segmentOfNoteFileName,
  type VaultLayout,
} from "./layout.js";
import { reportPathLength, toLongPath, type PathLengthReport } from "./path-guard.js";
import { renameWithRetry } from "./fs-retry.js";
import { readSettledFile } from "./partial-write.js";
import type { TrashItem } from "./trash.js";
import { vaultText } from "./messages/index.js";

export interface NoteRecord {
  readonly id: NoteId;
  readonly title: string;
  readonly categoryPath: string;
  readonly fileName: string;
  readonly created: string | null;
  readonly updated: string | null;
}

export type SaveOutcome =
  | { readonly ok: true; readonly record: NoteRecord; readonly html: string }
  | { readonly ok: false; readonly violations: readonly Violation[] };

export async function readNoteHtml(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
): Promise<string> {
  return readSettledFile(toLongPath(noteFile(layout, categoryPath, fileName)));
}

export async function readNoteRecord(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
): Promise<NoteRecord | null> {
  const html = await readNoteHtml(layout, categoryPath, fileName);
  const meta = readDocumentMeta(html);
  if (meta === null) return null;

  return {
    id: meta.id as NoteId,
    title: meta.title,
    categoryPath,
    fileName,
    created: meta.created,
    updated: meta.updated,
  };
}

/**
 * 본문을 저장한다. 스키마 검증을 통과하지 못하면 파일을 건드리지 않고
 * 위반 목록을 돌려준다.
 */
/** 파일을 건드리기 직전에 불린다. 워처가 앱 자신의 쓰기·지우기를 외부 변경으로 알리지 않게 미리 알린다 */
export interface FileChangeHooks {
  /** target 에 html 을 쓰기 직전 */
  readonly beforeWrite?: (target: string, html: string) => void;
  /** path 를 지우기 직전 */
  readonly beforeRemove?: (path: string) => void;
}

export async function saveNoteHtml(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
  html: string,
  now: string,
  hooks: FileChangeHooks = {},
): Promise<SaveOutcome> {
  const normalized = normalizeDocument(html, {
    updatedAt: now,
    imageSource: (imageId) => imageSourceOf(categoryPath, imageId),
    fileHref: (dataFile) => fileLinkHref(dataFile, categoryPath),
    diagramIds: { create: createDiagramId },
  });
  if (!normalized.ok) return { ok: false, violations: normalized.violations };

  const meta = readDocumentMeta(normalized.html);
  if (meta === null) {
    return {
      ok: false,
      violations: [{ kind: "invalidStructure", path: "", detail: vaultText().unreadableMeta }],
    };
  }

  const target = noteFile(layout, categoryPath, fileName);
  await mkdir(toLongPath(categoryDirectory(layout, categoryPath)), { recursive: true });
  hooks.beforeWrite?.(target, normalized.html);
  await writeFile(toLongPath(target), normalized.html, "utf8");

  return {
    ok: true,
    html: normalized.html,
    record: {
      id: meta.id as NoteId,
      title: meta.title,
      categoryPath,
      fileName,
      created: meta.created,
      updated: meta.updated,
    },
  };
}

/** 폴더 안에서 겹치지 않는 파일명을 만든다. */
export async function uniqueNoteFileName(
  layout: VaultLayout,
  categoryPath: string,
  title: string,
): Promise<string> {
  const base = toSafeSegment(title);
  const directory = categoryDirectory(layout, categoryPath);

  let taken: readonly string[] = [];
  try {
    taken = (await readdir(toLongPath(directory))).filter(isNoteFileName);
  } catch {
    taken = [];
  }

  const used = new Set(taken.map((name) => name.toLowerCase()));
  let candidate = noteFileNameOf(base);
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = noteFileNameOf(`${base}-${suffix}`);
    suffix += 1;
  }
  return candidate;
}

export interface CreateNoteOutcome {
  readonly outcome: SaveOutcome;
  readonly pathReport: PathLengthReport;
}

export async function createNote(
  layout: VaultLayout,
  categoryPath: string,
  title: string,
  now: string,
): Promise<CreateNoteOutcome> {
  const fileName = await uniqueNoteFileName(layout, categoryPath, title);
  const document = createEmptyDocument(createNoteId(), title, now);
  const pathReport = reportPathLength(noteFile(layout, categoryPath, fileName));

  if (!document.ok) {
    return { outcome: { ok: false, violations: document.violations }, pathReport };
  }
  const outcome = await saveNoteHtml(layout, categoryPath, fileName, document.html, now);
  return { outcome, pathReport };
}

/** 복제본의 제목. "원래 제목 (사본)" */
export function copyTitleOf(title: string): string {
  return vaultText().copyTitle(title);
}

/**
 * 노트를 다른(또는 같은) 카테고리에 복사한다. 새 ID·만든 시각. 같은 카테고리면 제목에 "(사본)" 을 붙인다.
 * 이미지는 같은 폴더를 가리킨다(편집하면 그때 갈라진다). 이미지 src 는 저장할 때 새 위치에 맞게 다시 계산된다.
 */
export async function copyNote(
  layout: VaultLayout,
  fromCategoryPath: string,
  fileName: string,
  toCategoryPath: string,
  now: string,
): Promise<CreateNoteOutcome> {
  const html = await readNoteHtml(layout, fromCategoryPath, fileName);
  const original = readDocumentMeta(html)?.title ?? segmentOfNoteFileName(fileName);
  const title = fromCategoryPath === toCategoryPath ? copyTitleOf(original) : original;
  const copyFileName = await uniqueNoteFileName(layout, toCategoryPath, title);
  const pathReport = reportPathLength(noteFile(layout, toCategoryPath, copyFileName));
  const document = asNewDocument(html, createNoteId(), title, now, createDiagramId);
  if (!document.ok) return { outcome: { ok: false, violations: document.violations }, pathReport };
  return { outcome: await saveNoteHtml(layout, toCategoryPath, copyFileName, document.html, now), pathReport };
}

/** 제목과 파일명을 함께 바꾼다. 노트 ID 는 그대로 둔다. */
export async function renameNote(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
  title: string,
  now: string,
  hooks: FileChangeHooks = {},
): Promise<SaveOutcome> {
  const html = await readNoteHtml(layout, categoryPath, fileName);
  const retitled = withTitle(html, title, now);
  if (!retitled.ok) return { ok: false, violations: retitled.violations };

  const desired = toSafeSegment(title);
  const nextFileName =
    desired === segmentOfNoteFileName(fileName)
      ? fileName
      : await uniqueNoteFileName(layout, categoryPath, title);

  const saved = await saveNoteHtml(layout, categoryPath, nextFileName, retitled.html, now, hooks);
  if (saved.ok && nextFileName !== fileName) {
    const previous = noteFile(layout, categoryPath, fileName);
    hooks.beforeRemove?.(previous);
    await rm(toLongPath(previous), { force: true });
  }
  return saved;
}

export interface MoveNoteOutcome {
  /** 옮긴 뒤 메타를 읽지 못하면 null. 파일은 이미 옮겨져 있다. */
  readonly record: NoteRecord | null;
  readonly fileName: string;
  readonly pathReport: PathLengthReport;
}

/** 다른 카테고리로 옮긴다. 본문과 ID 는 건드리지 않는다. */
export async function moveNote(
  layout: VaultLayout,
  fromCategoryPath: string,
  fileName: string,
  toCategoryPath: string,
): Promise<MoveNoteOutcome> {
  const target = await uniqueNoteFileName(
    layout,
    toCategoryPath,
    segmentOfNoteFileName(fileName),
  );
  const targetFile = noteFile(layout, toCategoryPath, target);
  await mkdir(toLongPath(categoryDirectory(layout, toCategoryPath)), { recursive: true });
  await renameWithRetry(noteFile(layout, fromCategoryPath, fileName), targetFile);
  return {
    record: await readNoteRecord(layout, toCategoryPath, target),
    fileName: target,
    pathReport: reportPathLength(targetFile),
  };
}

/**
 * 옮긴 노트의 이미지 src 와 Vault 안 파일 링크의 href 를 새 깊이에 맞춰 다시 쓴다. 고쳐 쓴 내용을 돌려주고, 고칠 것이 없으면 null.
 * 내용이 바뀐 것은 아니므로 수정 시각은 그대로 둔다.
 */
export async function retargetNoteImages(
  layout: VaultLayout,
  categoryPath: string,
  fileName: string,
): Promise<string | null> {
  const html = await readNoteHtml(layout, categoryPath, fileName);
  if (!html.includes("data-img") && !html.includes("data-file")) return null;
  const normalized = normalizeDocument(html, {
    imageSource: (imageId) => imageSourceOf(categoryPath, imageId),
    fileHref: (dataFile) => fileLinkHref(dataFile, categoryPath),
  });
  if (!normalized.ok || normalized.html === html) return null;
  await writeFile(toLongPath(noteFile(layout, categoryPath, fileName)), normalized.html, "utf8");
  return normalized.html;
}

