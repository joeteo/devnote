import { Extension, type Editor } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { parseNoteLink } from "@shared/vault-model/index.js";
import { isAllowedLinkHref } from "./link-href.js";
import type { NoteLinkServices } from "./note-link-services.js";

/**
 * a[href]. 저장 형식은 href 하나만 둔다(target·rel 은 내보낼 때 붙인다).
 * 링크 끝에서 이어 쳐도 링크가 늘어나지 않는다.
 */
export const StoredLink = Link.extend({
  inclusive: false,
}).configure({
  openOnClick: false,
  enableClickSelection: false,
  autolink: true,
  linkOnPaste: true,
  HTMLAttributes: { target: null, rel: null, class: null },
  isAllowedUri: (url) => isAllowedLinkHref(url),
  shouldAutoLink: (url) => /^(https?:\/\/|www\.)/i.test(url),
});

const noteLinkStateKey = new PluginKey<DecorationSet>("noteLinkState");

/** 트리가 바뀌면 부른다. 가리키는 노트가 사라지거나 돌아온 링크의 표시를 다시 계산한다. */
export function refreshNoteLinks(editor: Editor): void {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(noteLinkStateKey, "refresh"));
}

function noteLinkDecorations(doc: ProseMirrorNode, exists: (id: string) => boolean): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const link = node.marks.find((mark) => mark.type.name === "link");
    const href = link?.attrs["href"];
    if (typeof href !== "string") return;
    const noteId = parseNoteLink(href);
    if (noteId === null) return;
    decorations.push(
      Decoration.inline(pos, pos + node.nodeSize, {
        class: exists(noteId) ? "note-link" : "note-link broken",
      }),
    );
  });
  return DecorationSet.create(doc, decorations);
}

export interface NoteLinkOptions {
  readonly services: NoteLinkServices | null;
}

/** 노트 링크의 화면 동작: 깨진 링크 취소선, Ctrl+클릭으로 열기, Ctrl+K 입력창. */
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
          init: (_, state) => noteLinkDecorations(state.doc, (id) => services.exists(id)),
          apply: (tr, previous) =>
            tr.docChanged || tr.getMeta(noteLinkStateKey) !== undefined
              ? noteLinkDecorations(tr.doc, (id) => services.exists(id))
              : previous,
        },
        props: {
          decorations: (state) => noteLinkStateKey.getState(state),
          handleClick: (_view, _pos, event) => {
            if (!(event.ctrlKey || event.metaKey)) return false;
            const anchor = (event.target as Element | null)?.closest("a[href]");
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
