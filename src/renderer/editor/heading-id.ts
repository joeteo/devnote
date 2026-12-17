import { Extension, type Editor } from "@tiptap/core";
import { Fragment, Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { HeadingEntry } from "@shared/schema/index.js";
import { createHeadingId } from "@shared/vault-model/index.js";

/**
 * 제목 ID(설계서 4.6절). 제목에 처음 링크를 걸 때 붙고, 글자·단계를 바꿔도 남는다.
 * 같은 노트에 복사해 붙인 제목은 ID 없이 들어가고, 잘라 붙이거나 끌어 옮긴 제목은 ID 를 지킨다.
 */

const HEADING = "heading";

/** 편집기 문서의 제목들. 문서 순서이고 저장 형식의 headingsOf 와 같은 차례다 */
export function headingEntriesIn(doc: ProseMirrorNode): (HeadingEntry & { readonly pos: number })[] {
  const entries: (HeadingEntry & { readonly pos: number })[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== HEADING) return true;
    const id = node.attrs["id"];
    entries.push({
      pos,
      level: ((node.attrs["level"] as number) - 1) as 1 | 2 | 3,
      text: node.textContent.replace(/\s+/g, " ").trim(),
      id: typeof id === "string" ? id : null,
    });
    return false;
  });
  return entries;
}

/** 문서에 있는 제목 ID */
export function headingIdsIn(doc: ProseMirrorNode): Set<string> {
  const ids = new Set<string>();
  doc.descendants((node) => {
    if (node.type.name !== HEADING) return true;
    const id = node.attrs["id"];
    if (typeof id === "string") ids.add(id);
    return false;
  });
  return ids;
}

/** 우클릭한 자리의 제목. 제목이 아니면 null */
export function headingPosAt(editor: Editor, target: EventTarget | null): number | null {
  const element = target instanceof Element ? target.closest("h2, h3, h4") : null;
  if (element === null || !editor.view.dom.contains(element)) return null;
  try {
    const pos = editor.view.posAtDOM(element, 0) - 1;
    return editor.state.doc.nodeAt(pos)?.type.name === HEADING ? pos : null;
  } catch {
    return null;
  }
}

/** pos 의 제목에 ID 를 준다(이미 있으면 그것). 되돌리기 기록에 남기지 않는다. 제목이 아니면 null */
export function ensureHeadingId(view: EditorView, pos: number): string | null {
  const node = view.state.doc.nodeAt(pos);
  if (node?.type.name !== HEADING) return null;
  const current = node.attrs["id"];
  if (typeof current === "string") return current;
  const taken = headingIdsIn(view.state.doc);
  let id: string = createHeadingId();
  while (taken.has(id)) id = createHeadingId();
  view.dispatch(view.state.tr.setNodeAttribute(pos, "id", id).setMeta("addToHistory", false));
  return id;
}

function withoutIds(fragment: Fragment, taken: ReadonlySet<string>): Fragment {
  const children: ProseMirrorNode[] = [];
  fragment.forEach((child) => {
    const id = child.attrs["id"];
    if (child.type.name === HEADING && typeof id === "string" && taken.has(id)) {
      children.push(child.type.create({ ...child.attrs, id: null }, child.content, child.marks));
    } else children.push(child.copy(withoutIds(child.content, taken)));
  });
  return Fragment.from(children);
}

/** 제목을 둘로 나누면(제목 가운데서 Enter) 뒤쪽도 같은 ID 를 받는다. 뒤의 것을 지운다 */
function withUniqueHeadingIds(state: EditorState): Transaction | null {
  const seen = new Set<string>();
  let tr: Transaction | null = null;
  state.doc.descendants((node, pos) => {
    if (node.type.name !== HEADING) return true;
    const id = node.attrs["id"];
    if (typeof id !== "string") return false;
    if (seen.has(id)) tr = (tr ?? state.tr).setNodeAttribute(pos, "id", null);
    else seen.add(id);
    return false;
  });
  if (tr !== null) (tr as Transaction).setMeta("addToHistory", false);
  return tr;
}

export const HeadingIds = Extension.create({
  name: "headingIds",

  addGlobalAttributes() {
    return [
      {
        types: [HEADING],
        attributes: {
          id: {
            default: null,
            parseHTML: (element) => element.getAttribute("data-id"),
            renderHTML: (attributes) => (typeof attributes["id"] === "string" ? { "data-id": attributes["id"] } : {}),
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("headingIds"),
        props: {
          // 같은 노트에 이미 있는 ID 는 복사본이다. 끌어 옮기기는 원래 것이 곧 사라지므로 지킨다
          transformPasted: (slice, view) => {
            if (view.dragging?.move === true) return slice;
            const taken = headingIdsIn(view.state.doc);
            return taken.size === 0 ? slice : new Slice(withoutIds(slice.content, taken), slice.openStart, slice.openEnd);
          },
        },
        appendTransaction: (transactions, _old, state) => (transactions.some((tr) => tr.docChanged) ? withUniqueHeadingIds(state) : null),
      }),
    ];
  },
});
