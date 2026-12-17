import { Extension, type Editor } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import { Fragment, Slice, type Mark, type MarkType, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { isFileLinkHref, isValidFileLink, parseNoteLinkTarget } from "@shared/vault-model/index.js";
import { buttonLookOf, buttonValueOf } from "@shared/render/link-button.js";
import { headingExistsIn, onHeadingLinkStates } from "./heading-link-status.js";
import { headingIdsIn } from "./heading-id.js";
import { isAllowedLinkHref } from "./link-href.js";
import { editorText } from "./messages/index.js";
import type { NoteLinkServices } from "./note-link-services.js";

/**
 * a[href]. 저장 형식은 href, 파일 링크의 data-file, 버튼 모양의 data-button 만 둔다(target·rel 은 내보낼 때 붙인다).
 * 파일 링크의 href 는 저장할 때 data-file 로 다시 계산한다. 링크 끝에서 이어 쳐도 링크가 늘어나지 않는다.
 */
export const StoredLink = Link.extend({
  inclusive: false,

  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), linkEndRewrite(this.type)];
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      file: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-file"),
        renderHTML: (attributes: Record<string, unknown>) => (typeof attributes["file"] === "string" ? { "data-file": attributes["file"] } : {}),
      },
      button: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const value = element.getAttribute("data-button");
          return value === null ? null : buttonValueOf(buttonLookOf(value));
        },
        renderHTML: (attributes: Record<string, unknown>) => (typeof attributes["button"] === "string" ? { "data-button": attributes["button"] } : {}),
      },
    };
  },

  // 파일 주소 꼴의 href 는 data-file 이 있을 때만 링크로 읽는다(웹에서 붙인 상대 주소는 글자로)
  parseHTML() {
    return [
      {
        tag: "a[href]",
        getAttrs: (element: HTMLElement) => {
          const file = element.getAttribute("data-file");
          if (file !== null) return isValidFileLink(file) ? null : false;
          return isAllowedLinkHref(element.getAttribute("href") ?? "") ? null : false;
        },
      },
    ];
  },
}).configure({
  openOnClick: false,
  enableClickSelection: false,
  autolink: true,
  linkOnPaste: true,
  HTMLAttributes: { target: null, rel: null, class: null },
  isAllowedUri: (url) => isAllowedLinkHref(url) || isFileLinkHref(url),
  shouldAutoLink: (url) => /^(https?:\/\/|www\.)/i.test(url),
});

/** 링크 끝을 고쳐 쓰는 중인 범위. start 는 남은 링크 글자의 끝, end 는 이어 친 글자의 끝. closed 면 링크를 입히고 끝낸다 */
interface LinkRewrite {
  readonly mark: Mark;
  readonly start: number;
  readonly end: number;
  readonly closed: boolean;
}

const linkRewriteKey = new PluginKey<LinkRewrite | null>("linkEndRewrite");

/** 마지막 단계가 링크 글자를 지우고 커서가 남은 링크의 끝에 있으면 그 링크 */
function linkEndAfterDeletion(tr: Transaction, state: EditorState, linkType: MarkType): Mark | null {
  if (!tr.docChanged || !state.selection.empty) return null;
  const deletedLink = tr.steps.some((step, index) => {
    if (!(step instanceof ReplaceStep) || step.slice.size !== 0 || step.from === step.to) return false;
    return tr.docs[index]?.rangeHasMark(step.from, step.to, linkType) === true;
  });
  if (!deletedLink) return null;
  const $cursor = state.selection.$from;
  const link = $cursor.nodeBefore?.marks.find((mark) => mark.type === linkType);
  if (link === undefined || link.isInSet($cursor.nodeAfter?.marks ?? [])) return null;
  return link;
}

/**
 * 링크 끝 글자를 지운 바로 뒤에 이어 친 글자는 링크 문구로 잇는다(끝을 고쳐 쓰기).
 * 친 범위를 따라가며 링크를 입힌다. 띄어쓰기·Enter 나 커서 이동에서 끝나고, 그 앞까지만 링크다.
 */
function linkEndRewrite(linkType: MarkType): Plugin<LinkRewrite | null> {
  return new Plugin<LinkRewrite | null>({
    key: linkRewriteKey,
    state: {
      init: () => null,
      apply: (tr, value) => {
        const meta = tr.getMeta(linkRewriteKey) as LinkRewrite | null | undefined;
        if (meta !== undefined) return meta;
        if (value === null) return null;
        const start = tr.mapping.map(value.start, -1);
        const closed = { ...value, start, end: tr.mapping.map(value.end, -1), closed: true };
        if (value.closed) return closed;
        const { empty, from } = tr.selection;
        if (!tr.docChanged) return tr.selectionSet && from !== value.end ? closed : value;
        const end = Math.max(tr.mapping.map(value.end, 1), from);
        if (!empty || from < start || from > end || !tr.doc.resolve(start).sameParent(tr.doc.resolve(end))) return closed;
        const space = tr.doc.textBetween(start, end, "", "\ufffc").search(/\s/);
        return space < 0 ? { ...value, start, end } : { ...value, start, end: start + space, closed: true };
      },
    },
    appendTransaction: (transactions, _old, state) => {
      const last = transactions[transactions.length - 1];
      const link = last === undefined ? null : linkEndAfterDeletion(last, state, linkType);
      if (link === null) return null;
      const from = state.selection.from;
      return state.tr.setMeta(linkRewriteKey, { mark: link, start: from, end: from, closed: false });
    },
    view: () => ({ update: (view) => linkRewrittenText(view) }),
    props: {
      handleDOMEvents: {
        // 조합이 끝난 글자에 입힌다
        compositionend: (view) => {
          setTimeout(() => linkRewrittenText(view));
          return false;
        },
      },
    },
  });
}

/** 고쳐 쓰는 범위에 링크가 빠진 글자가 있으면 입힌다. 조합 중에는 서식을 바꾸지 않는다(입력기 조합이 끊긴다) */
function linkRewrittenText(view: EditorView): void {
  if (view.isDestroyed || view.composing) return;
  const rewrite = linkRewriteKey.getState(view.state);
  if (rewrite == null) return;
  let unlinked = false;
  if (rewrite.end > rewrite.start) {
    view.state.doc.nodesBetween(rewrite.start, rewrite.end, (node) => {
      if (node.isText && !rewrite.mark.isInSet(node.marks)) unlinked = true;
    });
  }
  if (!unlinked && !rewrite.closed) return;
  const tr = unlinked ? view.state.tr.addMark(rewrite.start, rewrite.end, rewrite.mark).setMeta("addToHistory", false) : view.state.tr;
  view.dispatch(rewrite.closed ? tr.setMeta(linkRewriteKey, null) : tr);
}

const noteLinkStateKey = new PluginKey<DecorationSet>("noteLinkState");

/** 트리가 바뀌면 부른다. 가리키는 노트가 사라지거나 돌아온 링크의 표시를 다시 계산한다. */
export function refreshNoteLinks(editor: Editor): void {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(noteLinkStateKey, "refresh"));
}

/** 노트가 없거나, 제목 링크인데 그 제목이 없으면 깨진 링크다. 지금 노트의 제목은 편집 중인 글에서 본다 */
function noteLinkDecorations(doc: ProseMirrorNode, services: NoteLinkServices): DecorationSet {
  const decorations: Decoration[] = [];
  let ownHeadings: ReadonlySet<string> | null = null;
  const intact = (noteId: string, headingId: string | null): boolean => {
    if (!services.exists(noteId)) return false;
    if (headingId === null) return true;
    if (noteId !== services.currentNoteId) return headingExistsIn(noteId, headingId) !== false;
    ownHeadings ??= headingIdsIn(doc);
    return ownHeadings.has(headingId);
  };
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const link = node.marks.find((mark) => mark.type.name === "link");
    const href = link?.attrs["href"];
    if (typeof href !== "string") return;
    const target = parseNoteLinkTarget(href);
    if (target === null) return;
    decorations.push(
      Decoration.inline(pos, pos + node.nodeSize, {
        class: intact(target.noteId, target.headingId) ? "note-link" : "note-link broken",
      }),
    );
  });
  return DecorationSet.create(doc, decorations);
}

/** 이 노트의 제목 링크를 붙이면 "노트 › 제목" 문구에서 노트 이름을 뗀다 */
function withoutOwnNoteName(slice: Slice, services: NoteLinkServices): Slice {
  const title = services.titleOf(services.currentNoteId);
  if (title === null) return slice;
  const prefix = editorText().headingLinkText(title, "");
  const strip = (fragment: Fragment): Fragment => {
    const children: ProseMirrorNode[] = [];
    fragment.forEach((child) => {
      const target = child.isText ? parseNoteLinkTarget(String(child.marks.find((mark) => mark.type.name === "link")?.attrs["href"] ?? "")) : null;
      const text = child.text ?? "";
      if (target?.noteId === services.currentNoteId && target.headingId !== null && text.startsWith(prefix) && text.length > prefix.length) {
        children.push(child.type.schema.text(text.slice(prefix.length), child.marks));
      } else children.push(child.isText ? child : child.copy(strip(child.content)));
    });
    return Fragment.from(children);
  };
  return new Slice(strip(slice.content), slice.openStart, slice.openEnd);
}

export interface NoteLinkOptions {
  readonly services: NoteLinkServices | null;
}

/** 링크를 여는 누르기인가: Ctrl+클릭, 버튼 모양 링크는 그냥 클릭 */
export function opensLink(event: MouseEvent): boolean {
  if (event.ctrlKey || event.metaKey) return true;
  return event.button === 0 && !event.shiftKey && !event.altKey && (event.target as Element | null)?.closest("a[data-button]") != null;
}

/** 노트 링크의 화면 동작: 깨진 링크 취소선, 눌러 열기, Ctrl+K 입력창. */
export const NoteLinks = Extension.create<NoteLinkOptions>({
  name: "noteLinks",

  addOptions() {
    return { services: null };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-k": () => {
        this.options.services?.editLink();
        return this.options.services !== null;
      },
    };
  },

  addProseMirrorPlugins() {
    const services = this.options.services;
    if (services === null) return [];
    return [
      new Plugin<DecorationSet>({
        key: noteLinkStateKey,
        state: {
          init: (_, state) => noteLinkDecorations(state.doc, services),
          apply: (tr, previous) =>
            tr.docChanged || tr.getMeta(noteLinkStateKey) !== undefined ? noteLinkDecorations(tr.doc, services) : previous,
        },
        // 다른 노트의 제목을 색인에서 받으면 다시 그린다
        view: (view) => {
          const stop = onHeadingLinkStates(() => {
            if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(noteLinkStateKey, "refresh"));
          });
          return { destroy: stop };
        },
        props: {
          decorations: (state) => noteLinkStateKey.getState(state),
          transformPasted: (slice) => withoutOwnNoteName(slice, services),
          handleClick: (_view, _pos, event) => {
            if (!opensLink(event)) return false;
            const anchor = (event.target as Element | null)?.closest("a[href]");
            // 파일 링크는 FileLinks 가 연다
            if (anchor?.hasAttribute("data-file") === true) return false;
            const href = anchor?.getAttribute("href");
            if (href === null || href === undefined) return false;
            services.open(href);
            return true;
          },
        },
      }),
    ];
  },
});
