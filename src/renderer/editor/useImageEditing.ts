import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Scene, ScenePicture } from "@shared/scene/index.js";
import { reportError } from "../shell/notice-store.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { bumpImageVersion } from "./asset-versions.js";
import { followImageRevisions, ImageEditUndo, readComposite, type ImageRevision, type NoteLocation } from "./image-edit-undo.js";
import { editorText } from "./messages/index.js";

export interface ImageEditSession {
  readonly imageId: string;
  readonly caption: string;
  readonly scene: Scene;
}

/** 이 이미지 ID 를 쓰는 이미지 블록 수. 노트 안에서 복사해 붙이면 둘이 된다. */
function countFigures(editor: Editor, imageId: string): number {
  let count = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "figure" && node.attrs["imageId"] === imageId) count += 1;
    return node.type.name !== "figure";
  });
  return count;
}

/**
 * 편집을 마친 이미지 블록에 새 판과 합성 결과 크기(자르기·캔버스 넓히기)를 적는다.
 * 노트 되돌리기의 한 단계가 되도록 앞뒤 입력과 묶이지 않게 한다
 */
function markEdited(editor: Editor, imageId: string, attrs: { readonly width: number; readonly height: number; readonly sceneRevision: number }): void {
  if (editor.isDestroyed) return;
  const tr = closeHistory(editor.state.tr);
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "figure" && node.attrs["imageId"] === imageId) tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
    return node.type.name !== "figure";
  });
  if (!tr.docChanged) return;
  editor.view.dispatch(tr);
  // 뒤이어 친 글도 이 단계에 묶이지 않게 기록을 닫는다
  editor.view.dispatch(closeHistory(editor.state.tr));
}

/**
 * 노트의 이미지 블록에서 이미지 편집을 열고 닫는다.
 * 같은 이미지를 가리키는 블록이 따로 있으면 main 이 사본을 만들고, 이 블록만 사본을 가리키게 바꾼다.
 */
export function useImageEditing(editor: Editor, noteId: string) {
  const [session, setSession] = useState<ImageEditSession | null>(null);
  const noteLocation = useCallback((): NoteLocation | null => {
    const note = findNoteById(useTreeStore.getState().index, noteId);
    return note === null ? null : { categoryPath: note.categoryPath, fileName: note.fileName };
  }, [noteId]);
  const undo = useRef(new ImageEditUndo(noteLocation));
  /** 이번 편집에서 마지막으로 저장한 판. 한 번 열어 두 번 저장해도 판이 이어지게 한다 */
  const lastSaved = useRef<ImageRevision | null>(null);

  useEffect(() => followImageRevisions(editor, undo.current), [editor]);

  const begin = useCallback(
    async (pos: number): Promise<void> => {
      const node = editor.state.doc.nodeAt(pos);
      const note = noteLocation();
      if (node?.type.name !== "figure" || note === null) return;
      const imageId = node.attrs["imageId"] as string;
      try {
        const begun = await window.devnote.vault.beginImageEdit(
          imageId,
          note,
          countFigures(editor, imageId),
        );
        if (begun.imageId !== imageId) {
          const current = editor.state.doc.nodeAt(pos);
          if (current?.type.name === "figure" && current.attrs["imageId"] === imageId) {
            editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, imageId: begun.imageId }));
          }
        }
        lastSaved.current = null;
        setSession({ imageId: begun.imageId, caption: node.textContent, scene: begun.scene });
      } catch (cause) {
        reportError(editorText().imageEditorFailed, cause);
      }
    },
    [editor, noteLocation],
  );

  const save = useCallback(
    async (scene: Scene, composite: { readonly png: Uint8Array; readonly width: number; readonly height: number }, pictures: readonly ScenePicture[] = []): Promise<void> => {
      if (session === null) return;
      // 처음 편집하는 이미지면 덮어쓰기 전에 편집 전 합성 그림을 읽어 둔다(되돌릴 때 다시 그리지 않게)
      const before = lastSaved.current ?? { scene: session.scene, png: undo.current.tracks(session.imageId) ? null : await readComposite(session.imageId) };
      await window.devnote.vault.saveImageEdit(session.imageId, scene, composite.png, pictures, noteLocation());
      const after = { scene, png: composite.png };
      const sceneRevision = undo.current.record(session.imageId, before, after);
      lastSaved.current = after;
      markEdited(editor, session.imageId, { width: composite.width, height: composite.height, sceneRevision });
      bumpImageVersion(session.imageId);
    },
    [editor, noteLocation, session],
  );

  const close = useCallback(() => setSession(null), []);

  const withRevisions = useCallback((bodyHtml: string) => undo.current.withRevisions(bodyHtml), []);
  const forget = useCallback((imageIds: readonly string[]) => imageIds.forEach((imageId) => undo.current.forget(imageId)), []);

  return { session, begin, save, close, withRevisions, forget };
}
