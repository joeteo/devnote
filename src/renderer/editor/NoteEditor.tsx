import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import * as treeActions from "../tree/tree-actions.js";
import { categoryTrail, findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { AutosaveScheduler } from "./autosave.js";
import { Breadcrumb } from "./Breadcrumb.js";
import { EditorToolbar } from "./EditorToolbar.js";
import { ExternalChangeBar } from "./ExternalChangeBar.js";
import { useExternalNoteChange } from "./external-change.js";
import { editorExtensions } from "./extensions.js";
import { composeNoteDocument, parseNoteDocument, type NoteDocument } from "./note-document.js";
import { NoteTitle } from "./NoteTitle.js";
import { registerPendingSave } from "./pending-saves.js";
import { useSaveStatusStore } from "./save-status-store.js";
import { editorToStoredHtml, storedToEditorHtml } from "./schema-bridge.js";
import "./editor.css";

const AUTOSAVE = { debounceMs: 2000, maxWaitMs: 15000 } as const;

/** 열린 노트를 트리에서 찾아 편집기를 띄운다. 노트는 ID 로 찾으므로 이동·이름 바꾸기에도 그대로 열려 있다. */
export function NoteEditor() {
  const openNoteId = useWorkspaceStore((state) => state.openNoteId);
  const note = useTreeStore((state) => (openNoteId === null ? null : findNoteById(state.index, openNoteId)));

  if (note === null) {
    return (
      <div className="editor-empty">
        <p className="empty-state">트리에서 노트를 고르거나 새 노트를 만든다.</p>
      </div>
    );
  }
  return <NoteLoader key={note.id} note={note} />;
}

function NoteLoader({ note }: { readonly note: TreeNoteNode }) {
  const [loaded, setLoaded] = useState<{ readonly html: string; readonly document: NoteDocument } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // 처음 열 때 한 번만 읽는다. 이후 위치가 바뀌어도 편집 중인 내용이 진실이다.
  const initialLocation = useRef(note);
  useEffect(() => {
    let cancelled = false;
    const { categoryPath, fileName } = initialLocation.current;
    window.devnote.vault
      .readNote(categoryPath, fileName)
      .then((html) => {
        if (cancelled) return;
        const parsed = parseNoteDocument(html);
        if (parsed === null) setFailure("노트 형식을 읽을 수 없다");
        else setLoaded({ html, document: parsed });
      })
      .catch((cause: unknown) => {
        if (!cancelled) setFailure(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (failure !== null) {
    return (
      <div className="editor-empty">
        <p className="empty-state error">노트를 열지 못했다: {failure}</p>
      </div>
    );
  }
  if (loaded === null) return <div className="editor-empty" />;
  return <NoteEditorBody note={note} document={loaded.document} fileHtml={loaded.html} />;
}

interface NoteEditorBodyProps {
  readonly note: TreeNoteNode;
  readonly document: NoteDocument;
  /** 처음 읽은 파일 내용 그대로. 바깥 변경과 자기 쓰기를 가린다. */
  readonly fileHtml: string;
}

function NoteEditorBody({ note, document, fileHtml }: NoteEditorBodyProps) {
  const noteId = note.id;
  const renaming = useRef(false);
  /** article 속성(ID·만든 시각)의 출처. 바깥 내용을 불러오면 바뀐다. */
  const baseDocument = useRef(document);
  const knownHtml = useRef(fileHtml);
  const [conflict, setConflict] = useState<NoteDocument | null>(null);
  const conflicted = useRef(false);
  const index = useTreeStore((state) => state.index);
  const trail = useMemo(() => categoryTrail(index, note.categoryPath), [index, note.categoryPath]);

  const editor = useEditor({
    extensions: editorExtensions({ placeholder: "내용을 입력한다" }),
    content: storedToEditorHtml(document.bodyHtml),
    onUpdate: () => scheduler.markDirty(),
  });

  const scheduler = useMemo(
    () =>
      new AutosaveScheduler(async () => {
        const status = useSaveStatusStore.getState();
        const current = findNoteById(useTreeStore.getState().index, noteId);
        if (current === null || editor.isDestroyed) return;

        const html = composeNoteDocument(
          { ...baseDocument.current, title: current.title },
          editorToStoredHtml(editor.getHTML()),
        );
        try {
          const reply = await window.devnote.vault.saveNote(current.categoryPath, current.fileName, html);
          if (reply.ok) {
            knownHtml.current = reply.html;
            status.setSaved(new Date());
          } else status.setFailed(reply.violations[0]?.detail ?? "검증 실패");
        } catch (cause) {
          status.setFailed(cause instanceof Error ? cause.message : String(cause));
        }
      }, AUTOSAVE),
    // editor 는 이 컴포넌트가 사는 동안 바뀌지 않는다.
    [editor],
  );

  useEffect(() => {
    useSaveStatusStore.getState().reset();
    const unregister = registerPendingSave(() => scheduler.flush());
    return () => {
      // 노트를 바꾸거나 닫을 때 기다리지 않고 바로 저장한다. 내용은 호출 순간 떠 간다.
      void scheduler.flush();
      unregister();
      scheduler.dispose();
    };
  }, [scheduler]);

  const showDocument = (next: NoteDocument): void => {
    baseDocument.current = next;
    editor.commands.setContent(storedToEditorHtml(next.bodyHtml), { emitUpdate: false });
  };

  // 저장하지 않은 변경이 없으면 바로 다시 읽고, 있으면 저장을 멈추고 사용자에게 고르게 한다.
  useExternalNoteChange(noteId, knownHtml, (external) => {
    if (conflicted.current || scheduler.hasPendingChanges) {
      if (!conflicted.current) {
        conflicted.current = true;
        scheduler.suspend();
      }
      setConflict(external);
      return;
    }
    showDocument(external);
    reportNotice({ level: "info", text: "밖에서 바뀐 내용을 다시 읽었다" });
  });

  const resolveConflict = (keep: "external" | "mine"): void => {
    if (conflict === null) return;
    conflicted.current = false;
    setConflict(null);
    if (keep === "external") {
      scheduler.discard();
      showDocument(conflict);
      scheduler.resume();
      return;
    }
    scheduler.resume();
    void scheduler.flush();
  };

  const rename = async (title: string): Promise<void> => {
    if (renaming.current) return;
    renaming.current = true;
    try {
      await scheduler.flush();
      // 파일 위치가 바뀌는 동안 자동 저장이 옛 위치에 쓰지 않게 멈춘다.
      scheduler.suspend();
      try {
        const current = findNoteById(useTreeStore.getState().index, noteId);
        if (current !== null) await treeActions.renameNote(current, title);
      } finally {
        scheduler.resume();
      }
    } catch (cause) {
      reportError("이름을 바꾸지 못했다", cause);
    } finally {
      renaming.current = false;
    }
  };

  return (
    <div className="editor-pane">
      <EditorToolbar editor={editor} />
      {conflict !== null && (
        <ExternalChangeBar onLoadExternal={() => resolveConflict("external")} onKeepMine={() => resolveConflict("mine")} />
      )}
      <div className="editor-scroll">
        <article className="note-sheet">
          <Breadcrumb trail={trail} />
          <NoteTitle title={note.title} onRename={(title) => void rename(title)} onEnter={() => editor.commands.focus("start")} />
          <EditorContent editor={editor} className="note-body" />
        </article>
      </div>
    </div>
  );
}
