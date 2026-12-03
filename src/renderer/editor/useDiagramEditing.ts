import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { useCallback, useEffect, useRef, useState } from "react";

export interface DiagramEditSession {
  /** 연 다이어그램의 위치와 그때의 코드. 닫을 때 같은 블록을 찾는다 */
  readonly pos: number;
  readonly source: string;
  readonly caption: string;
  /** 새로 만드는 중. 노트에는 [완료]할 때 넣는다 */
  readonly creating: boolean;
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

/**
 * 다이어그램 편집 화면을 열고 닫는다. 노트의 다이어그램을 고칠 때는 닫을 때 바뀐 코드를 쓰고,
 * 새로 만들 때는 커서 자리를 기억해 뒀다가 [완료]할 때 넣는다(취소하면 노트에 아무것도 남지 않는다).
 */
export function useDiagramEditing(editor: Editor) {
  const [session, setSession] = useState<DiagramEditSession | null>(null);
  /** 새로 만들 다이어그램을 넣을 자리. 편집 화면이 열린 동안 노트가 바뀌면 따라 옮긴다 */
  const insertAt = useRef(0);

  const creating = session?.creating === true;
  useEffect(() => {
    if (!creating) return;
    const follow = ({ transaction }: { transaction: Transaction }): void => {
      insertAt.current = transaction.mapping.map(insertAt.current);
    };
    editor.on("transaction", follow);
    return () => {
      editor.off("transaction", follow);
    };
  }, [editor, creating]);

  const begin = useCallback(
    (pos: number): void => {
      const node = editor.state.doc.nodeAt(pos);
      if (node?.type.name !== "diagram") return;
      setSession({ pos, source: node.attrs["source"] as string, caption: node.textContent, creating: false });
    },
    [editor],
  );

  const beginNew = useCallback(
    (source: string): void => {
      insertAt.current = editor.state.selection.from;
      setSession({ pos: insertAt.current, source, caption: "", creating: true });
    },
    [editor],
  );

  const finish = useCallback(
    (source: string): void => {
      if (session === null) return;
      setSession(null);
      if (editor.isDestroyed) return;
      if (session.creating) {
        const at = Math.min(insertAt.current, editor.state.doc.content.size);
        editor.chain().focus().setTextSelection(at).insertDiagram(source).run();
        return;
      }
      if (source === session.source) return;
      const pos = findDiagram(editor, session);
      if (pos !== null) editor.chain().setDiagramSource(pos, source).focus().run();
    },
    [editor, session],
  );

  const cancel = useCallback((): void => {
    setSession(null);
    if (!editor.isDestroyed) editor.commands.focus();
  }, [editor]);

  return { session, begin, beginNew, finish, cancel };
}
