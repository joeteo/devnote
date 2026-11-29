import { Extension, type Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import { BLOCK_CATALOG, filterCatalog, type BlockCatalogItem } from "./block-catalog.js";
import { SlashMenu, type SlashMenuHandle, type SlashMenuProps } from "./SlashMenu.js";

const slashMenuKey = new PluginKey("slashMenu");

/** `/` 를 치면 블록 삽입 메뉴가 뜬다. 문단 안에서만 열린다. */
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
 * 툴바 `+ 삽입`. 커서 줄이 비어 있으면 그 자리에, 아니면 아래에 빈 줄을 만들고 `/` 메뉴를 연다.
 * 메뉴는 하나라서 고르는 경험이 `/` 와 같다.
 */
/** 블록 왼쪽 `+`. 그 블록이 빈 문단이면 그 자리에서, 아니면 바로 아래 새 줄에서 같은 메뉴를 연다. */
export function openBlockMenuAfter(editor: Editor, blockPos: number): void {
  const block = editor.state.doc.nodeAt(blockPos);
  if (block === null) return;
  if (block.type.name === "paragraph" && block.content.size === 0) {
    editor.chain().focus().setTextSelection(blockPos + 1).insertContent("/").run();
    return;
  }
  const after = blockPos + block.nodeSize;
  editor
    .chain()
    .focus()
    .insertContentAt(after, { type: "paragraph" })
    .setTextSelection(after + 1)
    .insertContent("/")
    .run();
}

export function openBlockMenu(editor: Editor): void {
  const { $from } = editor.state.selection;
  const chain = editor.chain().focus();
  if ($from.parent.textContent !== "" || $from.parent.type.name !== "paragraph") {
    chain.setTextSelection($from.end()).splitBlock().setParagraph();
  }
  chain.insertContent("/").run();
}
