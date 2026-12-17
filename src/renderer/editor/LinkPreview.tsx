import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { parseNoteLinkTarget } from "@shared/vault-model/index.js";
import { categoryTrail, findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { notePreviewText } from "./note-preview.js";
import { MOD_KEY_LABEL } from "../ui/shortcut-label.js";
import { editorText } from "./messages/index.js";
import { absolutePathOfLink } from "./file-link-status.js";

const SHOW_DELAY_MS = 350;

interface Hovered {
  readonly href: string;
  /** 파일 링크의 data-file. 아니면 null */
  readonly file: string | null;
  /** 버튼 모양 링크. 그냥 눌러 열리므로 Ctrl+클릭 안내를 뺀다 */
  readonly button: boolean;
  readonly left: number;
  readonly top: number;
}

/** 본문 링크에 마우스를 올리면 뜨는 카드. 노트 링크는 그 노트 앞부분, 바깥 링크는 주소를 보인다. */
export function LinkPreview({ editor }: { readonly editor: Editor }) {
  const [hovered, setHovered] = useState<Hovered | null>(null);

  useEffect(() => {
    const dom = editor.view.dom;
    let timer: number | undefined;
    const onOver = (event: MouseEvent): void => {
      const anchor = (event.target as Element | null)?.closest("a[href]");
      if (anchor === null || anchor === undefined) return;
      window.clearTimeout(timer);
      const rect = anchor.getBoundingClientRect();
      const href = anchor.getAttribute("href") ?? "";
      const file = anchor.getAttribute("data-file");
      timer = window.setTimeout(() => setHovered({ href, file, button: anchor.hasAttribute("data-button"), left: rect.left, top: rect.bottom + 6 }), SHOW_DELAY_MS);
    };
    const onOut = (event: MouseEvent): void => {
      const anchor = (event.target as Element | null)?.closest("a[href]");
      if (anchor === null || anchor === undefined) return;
      if (anchor.contains(event.relatedTarget as Node | null)) return;
      window.clearTimeout(timer);
      setHovered(null);
    };
    const hide = (): void => {
      window.clearTimeout(timer);
      setHovered(null);
    };
    dom.addEventListener("mouseover", onOver);
    dom.addEventListener("mouseout", onOut);
    dom.addEventListener("keydown", hide);
    return () => {
      window.clearTimeout(timer);
      dom.removeEventListener("mouseover", onOver);
      dom.removeEventListener("mouseout", onOut);
      dom.removeEventListener("keydown", hide);
    };
  }, [editor]);

  if (hovered === null) return null;
  const target = parseNoteLinkTarget(hovered.href);
  const left = Math.min(hovered.left, window.innerWidth - 360);
  const external = target === null && hovered.file === null;
  return (
    <div className="link-preview" role="tooltip" style={{ left, top: hovered.top }}>
      {hovered.file !== null ? (
        <ExternalPreview href={absolutePathOfLink(hovered.file)} />
      ) : target === null ? (
        <ExternalPreview href={hovered.href} />
      ) : (
        <NotePreview noteId={target.noteId} headingId={target.headingId} />
      )}
      {!hovered.button && <div className="link-preview-hint">
        <kbd>{MOD_KEY_LABEL}</kbd>
        {external ? editorText().modifierClickToOpenInBrowser : editorText().modifierClickToOpen}
      </div>}
    </div>
  );
}

function ExternalPreview({ href }: { readonly href: string }) {
  return <div className="link-preview-url">{href}</div>;
}

function NotePreview({ noteId, headingId }: { readonly noteId: string; readonly headingId: string | null }) {
  const index = useTreeStore((state) => state.index);
  const note = findNoteById(index, noteId);
  if (note === null) return <div className="link-preview-missing">{editorText().linkedNoteMissing}</div>;
  const trail = categoryTrail(index, note.categoryPath).map((category) => category.title).join(" / ");
  return (
    <>
      {trail !== "" && <div className="link-preview-trail">{trail}</div>}
      <div className="link-preview-title">{note.title}</div>
      <NoteExcerpt note={note} headingId={headingId} />
    </>
  );
}

function NoteExcerpt({ note, headingId }: { readonly note: TreeNoteNode; readonly headingId: string | null }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    notePreviewText(note, headingId)
      .then((preview) => !cancelled && setText(preview))
      .catch(() => !cancelled && setText(""));
    return () => {
      cancelled = true;
    };
  }, [note, headingId]);
  if (text === null) return <div className="link-preview-text muted">{editorText().loading}</div>;
  if (text === "") return <div className="link-preview-text muted">{editorText().noContent}</div>;
  return <div className="link-preview-text">{text}</div>;
}
