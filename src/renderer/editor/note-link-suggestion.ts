import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import { buildNoteLink, type NoteId } from "@shared/vault-model/index.js";
import { NoteLinkMenu, type NoteLinkMenuHandle, type NoteLinkMenuProps } from "./NoteLinkMenu.js";
import type { NoteLinkCandidate, NoteLinkServices } from "./note-link-services.js";

const noteLinkMenuKey = new PluginKey("noteLinkMenu");

export interface NoteLinkSuggestionOptions {
  readonly services: NoteLinkServices | null;
}

/** `[[` 를 치면 노트를 찾아 고른다. 고르면 노트 제목 글자에 note:// 링크가 걸린다. */
export const NoteLinkSuggestion = Extension.create<NoteLinkSuggestionOptions>({
  name: "noteLinkSuggestion",

  addOptions() {
    return { services: null };
  },

  addProseMirrorPlugins() {
    const services = this.options.services;
    if (services === null) return [];
    return [
      Suggestion<NoteLinkCandidate, NoteLinkCandidate>({
        editor: this.editor,
        pluginKey: noteLinkMenuKey,
        char: "[[",
        allowSpaces: true,
        startOfLine: false,
        allowedPrefixes: null,
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return $from.parent.type.name !== "codeBlock" && !$from.marks().some((mark) => mark.type.name === "code");
        },
        items: ({ query }) => [...services.search(query)],
        command: ({ editor, range, props }) =>
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent({
              type: "text",
              text: props.title,
              marks: [{ type: "link", attrs: { href: buildNoteLink(props.id as NoteId) } }],
            })
            .run(),
        render: () => {
          let renderer: ReactRenderer<NoteLinkMenuHandle, NoteLinkMenuProps> | null = null;
          let unmount: (() => void) | null = null;
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(NoteLinkMenu, { editor: props.editor, props });
              unmount = props.mount(renderer.element);
            },
            onUpdate: (props) => renderer?.updateProps(props),
            onKeyDown: ({ event }) => renderer?.ref?.onKeyDown(event) ?? false,
            onExit: () => {
              unmount?.();
              renderer?.destroy();
              renderer = null;
              unmount = null;
            },
          };
        },
      }),
    ];
  },
});
