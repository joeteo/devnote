import { useEffect, useState } from "react";
import type { LinkedNote } from "@shared/search/index.js";
import { revealAndOpenNote } from "../tree/tree-actions.js";
import { categoryTrail, findNoteById } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { editorText } from "./messages/index.js";

/**
 * 노트 끝, 각주 아래의 "이 노트를 참조하는 노트"(설계서 9.3절).
 * 문서가 아니다 — 앱이 역참조 색인에서 그린다. 저장·내보내기에 들어가지 않고, 없으면 보이지 않는다.
 */
export function Backlinks({ noteId }: { readonly noteId: string }) {
  const [links, setLinks] = useState<readonly LinkedNote[]>([]);
  const index = useTreeStore((state) => state.index);

  useEffect(() => {
    let alive = true;
    const load = (): void => {
      window.devnote.search.backlinks(noteId).then(
        (found) => alive && setLinks(found),
        () => undefined,
      );
    };
    load();
    const stop = window.devnote.search.onUpdated(load);
    return () => {
      alive = false;
      stop();
    };
  }, [noteId]);

  // 트리에 없는 노트(지워졌는데 색인이 아직 모르는 것)는 뺀다
  const shown = links.map((link) => findNoteById(index, link.id)).filter((note) => note !== null);
  if (shown.length === 0) return null;
  const text = editorText();

  return (
    <section className="backlinks" aria-label={text.backlinks}>
      <div className="backlinks-inner">
        <h2 className="backlinks-title">
          {text.backlinks} <span>{shown.length}</span>
        </h2>
        {shown.map((note) => (
          <button key={note.id} type="button" className="backlink" onClick={() => revealAndOpenNote(note)}>
            <span className="backlink-title">{note.title}</span>
            <span className="backlink-trail">{categoryTrail(index, note.categoryPath).map((category) => category.title).join(" / ")}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
