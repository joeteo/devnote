import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

/** 그림 블록(이미지·다이어그램) 바로 뒤 자리. 나란히 놓은 묶음 안이면 묶음 뒤다. */
export function afterFigure(doc: ProseMirrorNode, figurePos: number): number {
  const $pos = doc.resolve(figurePos);
  const figure = doc.nodeAt(figurePos);
  if ($pos.parent.type.name === "figureGroup") return $pos.after();
  return figurePos + (figure?.nodeSize ?? 0);
}

/** 캡션에서 Enter: 그 그림 아래에 새 문단을 넣고 커서를 옮긴다. 커서가 nodeName 의 캡션 안이 아니면 false. */
export function leaveCaptionBelow(editor: Editor, nodeName: string): boolean {
  const { $from } = editor.state.selection;
  if ($from.parent.type.name !== nodeName) return false;
  const after = afterFigure(editor.state.doc, $from.before());
  return editor.chain().insertContentAt(after, { type: "paragraph" }).setTextSelection(after + 1).run();
}
