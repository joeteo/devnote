import { useEffect, useRef, type RefObject } from "react";
import type { ExternalChange, TreeNoteNode } from "@shared/ipc/contract.js";
import { noteVaultPath } from "@shared/vault-model/index.js";
import { reportNotice } from "../shell/notice-store.js";
import { findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { parseNoteDocument, type NoteDocument } from "./note-document.js";
import { editorText } from "./messages/index.js";

/** 외부 변경 묶음에 이 노트 파일이 바뀐 것이 들어 있는가. 지워진 것은 트리가 다룬다. */
export function touchesNote(changes: readonly ExternalChange[], note: TreeNoteNode): boolean {
  const path = noteVaultPath(note.categoryPath, note.fileName);
  return changes.some((change) => change.kind !== "removed" && change.path === path);
}

/**
 * 열린 노트 파일이 밖(AI·탐색기·다른 편집기)에서 바뀌면 새 내용을 넘긴다.
 * knownHtml 은 이 편집기가 마지막으로 읽거나 쓴 파일 내용이다. 같으면 자기 쓰기의 메아리로 보고 무시한다.
 */
export function useExternalNoteChange(
  noteId: string,
  knownHtml: RefObject<string>,
  onChange: (document: NoteDocument, html: string) => void,
): void {
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(
    () =>
      window.devnote.vault.onExternalChange((changes) => {
        const note = findNoteById(useTreeStore.getState().index, noteId);
        if (note === null || !touchesNote(changes, note)) return;

        window.devnote.vault.readNote(note.categoryPath, note.fileName).then(
          (html) => {
            if (html === knownHtml.current) return;
            const parsed = parseNoteDocument(html);
            if (parsed === null) {
              reportNotice({ level: "warn", text: editorText().externalChangeUnreadable });
              return;
            }
            knownHtml.current = html;
            latest.current(parsed, html);
          },
          () => undefined,
        );
      }),
    [noteId, knownHtml],
  );
}
