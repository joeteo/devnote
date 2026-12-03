import type { Editor } from "@tiptap/core";

/** 우클릭한 그림(이미지·다이어그램)의 ID. 그림이 아니면 null */
export interface FigureId {
  readonly kind: "image" | "diagram";
  readonly id: string;
}

export function figureIdAt(editor: Editor, target: EventTarget | null): FigureId | null {
  if (!(target instanceof Element)) return null;
  const figure = target.closest("figure");
  if (figure === null || !editor.view.dom.contains(figure)) return null;
  let pos: number;
  try {
    pos = editor.view.posAtDOM(figure, 0);
  } catch {
    return null;
  }
  const { doc } = editor.state;
  const $pos = doc.resolve(Math.min(pos, doc.content.size));
  const candidates = [doc.nodeAt(pos), pos > 0 ? doc.nodeAt(pos - 1) : null];
  for (let depth = $pos.depth; depth > 0; depth -= 1) candidates.push($pos.node(depth));
  for (const node of candidates) {
    if (node === null) continue;
    if (node.type.name === "diagram" && typeof node.attrs["id"] === "string") return { kind: "diagram", id: node.attrs["id"] };
    if (node.type.name === "figure" && typeof node.attrs["imageId"] === "string") return { kind: "image", id: node.attrs["imageId"] };
  }
  return null;
}
