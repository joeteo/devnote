import { Extension, type Editor } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isFileLinkHref, isValidFileLink, parseNoteLink } from "@shared/vault-model/index.js";
import { buttonLookOf, buttonValueOf } from "@shared/render/link-button.js";
import { isAllowedLinkHref } from "./link-href.js";
import type { NoteLinkServices } from "./note-link-services.js";

/**
 * a[href]. 저장 형식은 href, 파일 링크의 data-file, 버튼 모양의 data-button 만 둔다(target·rel 은 내보낼 때 붙인다).
 * 파일 링크의 href 는 저장할 때 data-file 로 다시 계산한다. 링크 끝에서 이어 쳐도 링크가 늘어나지 않는다.
 */
export const StoredLink = Link.extend({
  inclusive: false,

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
          init: (_, state) => noteLinkDecorations(state.doc, (id) => services.exists(id)),
          apply: (tr, previous) =>
            tr.docChanged || tr.getMeta(noteLinkStateKey) !== undefined
              ? noteLinkDecorations(tr.doc, (id) => services.exists(id))
              : previous,
        },
        props: {
          decorations: (state) => noteLinkStateKey.getState(state),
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
