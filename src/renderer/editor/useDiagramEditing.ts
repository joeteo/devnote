import type { Editor } from "@tiptap/core";
import { useCallback, useState } from "react";

export interface DiagramEditSession {
  /** 연 다이어그램의 위치와 그때의 코드. 닫을 때 같은 블록을 찾는다 */
  readonly pos: number;
  readonly source: string;
  readonly caption: string;
}

/** pos 의 다이어그램이 그대로면 그 자리, 아니면 같은 코드를 가진 다이어그램을 찾는다 */
function findDiagram(editor: Editor, session: DiagramEditSession): number | null {
  const node = editor.state.doc.nodeAt(session.pos);
  if (node?.type.name === "diagram" && node.attrs["source"] === session.source) return session.pos;
  let found: number | null = null;
  editor.state.doc.descendants((candidate, pos) => {
    if (found === null && candidate.type.name === "diagram" && candidate.attrs["source"] === session.source) found = pos;
    return found === null;
  });
  return found;
}

/** 노트의 다이어그램 블록에서 편집 화면을 열고, 닫을 때 바뀐 코드를 노트에 쓴다. */
export function useDiagramEditing(editor: Editor) {
  const [session, setSession] = useState<DiagramEditSession | null>(null);

  const begin = useCallback(
    (pos: number): void => {
      const node = editor.state.doc.nodeAt(pos);
      if (node?.type.name !== "diagram") return;
      setSession({ pos, source: node.attrs["source"] as string, caption: node.textContent });
    },
    [editor],
  );

  const finish = useCallback(
    (source: string): void => {
      if (session === null) return;
      setSession(null);
      if (editor.isDestroyed || source === session.source) return;
      const pos = findDiagram(editor, session);
      if (pos !== null) editor.chain().setDiagramSource(pos, source).focus().run();
    },
    [editor, session],
  );

  return { session, begin, finish };
}
