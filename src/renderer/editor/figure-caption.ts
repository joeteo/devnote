import { Extension, type Editor } from "@tiptap/core";
import { Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/** 캡션을 내용으로 가진 블록 */
const CAPTIONED_NODES: ReadonlySet<string> = new Set(["figure", "diagram"]);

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

/** 캡션 하나 안에서 고른 조각이면 캡션 글만 남긴다. 아니면 그대로 돌려준다 */
export function captionTextOnly(slice: Slice): Slice {
  let content = slice.content;
  for (let depth = 0; depth < slice.openStart && depth < slice.openEnd && content.childCount === 1; depth += 1) {
    const child = content.firstChild!;
    if (CAPTIONED_NODES.has(child.type.name)) return new Slice(child.content, slice.openStart - depth - 1, slice.openEnd - depth - 1);
    content = child.content;
  }
  return slice;
}

/** 캡션 글을 복사하거나 끌 때 그림을 딸려 보내지 않는다 */
export const CaptionClipboard = Extension.create({
  name: "captionClipboard",

  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey("captionClipboard"), props: { transformCopied: captionTextOnly } })];
  },
});
