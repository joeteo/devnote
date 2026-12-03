import { Extension, type Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import { BLOCK_CATALOG, filterCatalog, type BlockCatalogItem } from "./block-catalog.js";
import { SlashMenu, type SlashMenuHandle, type SlashMenuProps } from "./SlashMenu.js";

const slashMenuKey = new PluginKey("slashMenu");

/** `/` 를 치면 삽입 메뉴가 뜬다. 문단 안에서만 열린다. */
export const SlashCommand = Extension.create({
  name: "slashCommand",

  addProseMirrorPlugins() {
    return [
      Suggestion<BlockCatalogItem, BlockCatalogItem>({
        editor: this.editor,
        pluginKey: slashMenuKey,
        char: "/",
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return $from.parent.type.name === "paragraph" && !$from.marks().some((mark) => mark.type.name === "code");
        },
        items: ({ query }) => [...filterCatalog(BLOCK_CATALOG, query)],
        command: ({ editor, range, props }) => props.insert(editor.chain().focus().deleteRange(range)),
        render: () => {
          let renderer: ReactRenderer<SlashMenuHandle, SlashMenuProps> | null = null;
          let unmount: (() => void) | null = null;
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashMenu, { editor: props.editor, props });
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

/**
 * 툴바 `+ 삽입` 메뉴에서 고른 블록을 넣는다. 커서 줄이 빈 문단이면 그 자리에, 아니면 그 아래 새 줄에 넣는다.
 * 고르는 창을 먼저 여는 것(다이어그램·이미지)은 줄을 미리 만들지 않는다. 취소하면 본문에 아무것도 남지 않는다.
 */
export function insertBlockAtCursor(editor: Editor, item: BlockCatalogItem): void {
  const { $from } = editor.state.selection;
  const chain = editor.chain().focus();
  if (item.picker !== true && ($from.parent.textContent !== "" || $from.parent.type.name !== "paragraph")) {
    chain.setTextSelection($from.end()).splitBlock().setParagraph();
  }
  item.insert(chain);
}
