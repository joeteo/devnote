import { Extension, type Editor } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion from "@tiptap/suggestion";
import { filterCatalog, insertableBlocks, type BlockCatalogItem } from "./block-catalog.js";
import { SlashMenu } from "./SlashMenu.js";
import { renderSuggestionMenu } from "./suggestion-menu.js";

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
        items: ({ query, editor }) => [...filterCatalog(insertableBlocks(editor), query)],
        command: ({ editor, range, props }) => props.insert(editor.chain().focus().deleteRange(range)),
        render: renderSuggestionMenu(SlashMenu, ["Enter"]),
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
