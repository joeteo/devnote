import type { Editor } from "@tiptap/core";
import { useCallback, useState } from "react";
import type { Scene } from "@shared/scene/index.js";
import { reportError } from "../shell/notice-store.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { bumpImageVersion } from "./asset-versions.js";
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

/** 자르기·캔버스 넓히기로 합성 결과 크기가 바뀌면 이미지 블록의 크기(img width·height)도 맞춘다 */
function resizeFigures(editor: Editor, imageId: string, width: number, height: number): void {
  if (editor.isDestroyed) return;
  const tr = editor.state.tr;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "figure" && node.attrs["imageId"] === imageId && (node.attrs["width"] !== width || node.attrs["height"] !== height)) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, width, height });
    }
    return node.type.name !== "figure";
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

/**
 * 노트의 이미지 블록에서 이미지 편집을 열고 닫는다.
 * 같은 이미지를 가리키는 블록이 따로 있으면 main 이 사본을 만들고, 이 블록만 사본을 가리키게 바꾼다.
 */
export function useImageEditing(editor: Editor, noteId: string) {
  const [session, setSession] = useState<ImageEditSession | null>(null);

  const begin = useCallback(
    async (pos: number): Promise<void> => {
      const node = editor.state.doc.nodeAt(pos);
      const note = findNoteById(useTreeStore.getState().index, noteId);
      if (node?.type.name !== "figure" || note === null) return;
      const imageId = node.attrs["imageId"] as string;
      try {
        const begun = await window.devnote.vault.beginImageEdit(
          imageId,
          { categoryPath: note.categoryPath, fileName: note.fileName },
          countFigures(editor, imageId),
        );
        if (begun.imageId !== imageId) {
          const current = editor.state.doc.nodeAt(pos);
          if (current?.type.name === "figure" && current.attrs["imageId"] === imageId) {
            editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, imageId: begun.imageId }));
          }
        }
        setSession({ imageId: begun.imageId, caption: node.textContent, scene: begun.scene });
      } catch (cause) {
        reportError(editorText().imageEditorFailed, cause);
      }
    },
    [editor, noteId],
  );

  const save = useCallback(
    async (scene: Scene, composite: { readonly png: Uint8Array; readonly width: number; readonly height: number }): Promise<void> => {
      if (session === null) return;
      await window.devnote.vault.saveImageEdit(session.imageId, scene, composite.png);
      resizeFigures(editor, session.imageId, composite.width, composite.height);
      bumpImageVersion(session.imageId);
    },
    [editor, session],
  );

  const close = useCallback(() => setSession(null), []);

  return { session, begin, save, close };
}
