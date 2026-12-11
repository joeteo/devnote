import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { DOMParser as SchemaParser, Fragment, type Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { DETAILS_TOGGLE_ICON, iconSvg } from "@shared/render/icons.js";
import { editorText } from "./messages/index.js";

/**
 * 접기 글(설계서 4절 details). 제목 줄(summary)과 내용(블록)으로 된 접히는 상자.
 * 펼침 상태는 문서에 두지 않고 화면에만 둔다. 펼치고 접기만으로 노트가 바뀌지 않는다.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    foldedText: {
      /** 지금 줄을 접기 글로 감싸 펼친 채로 넣고 제목 줄에 커서를 둔다 */
      wrapInDetails: () => ReturnType;
    };
  }
}

/** 화면에 그린 접기 글 → 펼침을 바꾸는 함수 */
const openers = new WeakMap<Element, (open: boolean) => void>();

/** 앱이 켜져 있는 동안 노트마다 펼친 접기 글(문서 순서 번호). 앱을 다시 켜면 모두 접힌다 */
const openByNote = new Map<string, ReadonlySet<number>>();
/** 펼침을 기억하는 편집기 → 노트 ID. 버전 기록 미리보기처럼 등록하지 않은 편집기는 기억하지 않는다 */
const memoryKeys = new WeakMap<EditorView, string>();

function detailsPositions(view: EditorView): number[] {
  const positions: number[] = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === "details") positions.push(pos);
    return true;
  });
  return positions;
}

function rememberOpenDetails(view: EditorView): void {
  const noteId = memoryKeys.get(view);
  if (noteId === undefined) return;
  const open = new Set<number>();
  detailsPositions(view).forEach((pos, index) => {
    if (isOpenAt(view, pos)) open.add(index);
  });
  if (open.size === 0) openByNote.delete(noteId);
  else openByNote.set(noteId, open);
}

/** 이 노트에서 펼쳐 두었던 접기 글을 다시 펼친다. 내용을 새로 읽은 뒤에도 부른다 */
export function restoreOpenDetails(view: EditorView): void {
  const noteId = memoryKeys.get(view);
  const open = noteId === undefined ? undefined : openByNote.get(noteId);
  if (open === undefined) return;
  detailsPositions(view).forEach((pos, index) => {
    const dom = view.nodeDOM(pos);
    if (open.has(index) && dom instanceof Element) openers.get(dom)?.(true);
  });
}

/** 이 편집기의 펼침을 노트 ID 로 기억하고, 기억해 둔 것을 펼친다 */
export function keepOpenDetails(view: EditorView, noteId: string): void {
  memoryKeys.set(view, noteId);
  restoreOpenDetails(view);
}

/** pos 를 품은 접기 글을 모두 펼친다. 찾기·검색 결과·목차가 접힌 곳으로 갈 때 쓴다 */
export function revealDetails(view: EditorView, pos: number): void {
  const doc = view.state.doc;
  const $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    if ($pos.node(depth).type.name !== "details") continue;
    const dom = view.nodeDOM($pos.before(depth));
    if (dom instanceof Element) openers.get(dom)?.(true);
  }
}

/** 한 거래가 남긴 "이 자리를 펼쳐라". 새 접기 글은 그려진 뒤에야 펼칠 수 있다 */
const revealKey = new PluginKey<number | null>("detailsReveal");

const revealAfterUpdate = new Plugin<number | null>({
  key: revealKey,
  state: {
    init: () => null,
    apply: (tr) => (tr.getMeta(revealKey) as number | undefined) ?? null,
  },
  view: () => ({
    update(view) {
      const pos = revealKey.getState(view.state);
      if (pos !== null && pos !== undefined) revealDetails(view, pos);
    },
  }),
});

/** 저장 형식·붙여넣기·편집기 HTML 의 details 를 읽는다. 내용 칸 div 가 없어도 된다 */
function parseDetails(element: HTMLElement, schema: Schema): Fragment {
  const summary = Array.from(element.children).find((child) => child.tagName === "SUMMARY") ?? null;
  const title = (summary?.textContent ?? "").replace(/\s+/g, " ").trim();
  const holder = document.createElement("div");
  for (const child of Array.from(element.childNodes)) if (child !== summary) holder.appendChild(child.cloneNode(true));
  const only = holder.children.length === 1 ? holder.firstElementChild : null;
  const source = only?.matches('div[data-type="detailsContent"]') === true ? only : holder;
  const content = SchemaParser.fromSchema(schema).parse(source, { topNode: schema.nodes["detailsContent"]!.create() });
  return Fragment.from([schema.nodes["detailsSummary"]!.create(null, title === "" ? null : schema.text(title)), content]);
}

/** pos 의 접기 글이 화면에서 펼쳐져 있는가 */
function isOpenAt(view: EditorView, pos: number): boolean {
  const dom = view.nodeDOM(pos);
  return dom instanceof Element && dom.classList.contains("is-open");
}

/** 접을 때 커서가 내용 안에 있으면 제목 줄 끝으로 옮긴다. 보이지 않는 곳에 글이 들어가지 않게 */
function moveCaretOutOfContent(view: EditorView, pos: number): void {
  const node = view.state.doc.nodeAt(pos);
  const summary = node?.firstChild;
  if (node == null || summary == null) return;
  const contentStart = pos + 1 + summary.nodeSize;
  const { from, to } = view.state.selection;
  if (to <= contentStart || from >= pos + node.nodeSize) return;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, contentStart - 1)));
}

const FoldedDetails = Details.extend({
  parseHTML() {
    return [{ tag: "details", getContent: (dom, schema) => parseDetails(dom as HTMLElement, schema) }];
  },

  addNodeView() {
    return ({ editor, getPos }) => {
      const dom = document.createElement("div");
      dom.className = "details";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "details-toggle";
      toggle.contentEditable = "false";
      toggle.tabIndex = -1;
      toggle.innerHTML = iconSvg(DETAILS_TOGGLE_ICON, 16);
      const body = document.createElement("div");
      body.className = "details-body";
      dom.append(toggle, body);

      const setOpen = (open: boolean, remember = true): void => {
        dom.classList.toggle("is-open", open);
        const label = open ? editorText().collapseDetails : editorText().expandDetails;
        toggle.setAttribute("aria-expanded", String(open));
        toggle.setAttribute("aria-label", label);
        toggle.title = label;
        if (remember) rememberOpenDetails(editor.view);
      };
      setOpen(false, false);
      openers.set(dom, setOpen);

      // 누를 때 편집기 초점과 커서를 그대로 둔다
      toggle.addEventListener("mousedown", (event) => event.preventDefault());
      toggle.addEventListener("click", () => {
        const open = !dom.classList.contains("is-open");
        setOpen(open);
        const pos = typeof getPos === "function" ? getPos() : undefined;
        if (!open && typeof pos === "number") moveCaretOutOfContent(editor.view, pos);
      });

      return {
        dom,
        contentDOM: body,
        ignoreMutation: (mutation) => mutation.type !== "selection" && (toggle.contains(mutation.target) || mutation.target === dom),
        update: (updated) => updated.type === this.type,
        destroy: () => openers.delete(dom),
      };
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      wrapInDetails:
        () =>
        ({ commands, tr }) => {
          if (!commands.setDetails()) return false;
          tr.setMeta(revealKey, tr.selection.from);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    const parent = this.parent?.() ?? {};
    return {
      ...parent,
      // 제목 줄 맨 앞: 비었으면 접기만 풀어 내용을 남기고, 글이 있으면 상자를 통째로 고른다(콜아웃과 같다)
      // 펼친 제목 줄의 Enter: 내용 첫 줄이 비었으면 그 줄로 간다(빈 줄을 하나 더 만들지 않는다)
      Enter: (props) => {
        const { selection, schema, doc } = this.editor.state;
        const { empty, $head } = selection;
        if (empty && $head.parent.type === schema.nodes["detailsSummary"] && isOpenAt(this.editor.view, $head.before($head.depth - 1))) {
          const first = doc.nodeAt($head.after())?.firstChild;
          if (first?.isTextblock === true && first.content.size === 0) return this.editor.commands.setTextSelection($head.after() + 2);
        }
        return parent["Enter"]?.(props) ?? false;
      },
      Backspace: (props) => {
        const { selection, schema } = this.editor.state;
        const { empty, $anchor } = selection;
        if (!empty || $anchor.parent.type !== schema.nodes["detailsSummary"]) return false;
        if ($anchor.parentOffset !== 0) return parent["Backspace"]?.(props) ?? false;
        if ($anchor.parent.content.size === 0) return this.editor.commands.unsetDetails();
        return this.editor.commands.setNodeSelection($anchor.before($anchor.depth - 1));
      },
    };
  },

  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), revealAfterUpdate];
  },
});

/** 제목 줄. 비었으면 흐린 "제목" 을 보인다 */
const FoldedSummary = DetailsSummary.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("summary");
      dom.className = "details-summary";
      dom.setAttribute("data-placeholder", editorText().detailsTitlePlaceholder);
      const markEmpty = (size: number): void => {
        dom.classList.toggle("is-empty", size === 0);
      };
      markEmpty(node.content.size);
      return {
        dom,
        contentDOM: dom,
        update: (updated) => {
          if (updated.type !== this.type) return false;
          markEmpty(updated.content.size);
          return true;
        },
      };
    };
  },
});

/** 내용 칸. 보이고 숨기는 것은 CSS 가 바깥 상자의 is-open 으로 정한다 */
const FoldedContent = DetailsContent.extend({
  addNodeView() {
    return () => {
      const dom = document.createElement("div");
      dom.className = "details-content";
      dom.setAttribute("data-type", "detailsContent");
      return { dom, contentDOM: dom };
    };
  },
});

export const DetailsBlocks = [FoldedDetails, FoldedSummary, FoldedContent];
