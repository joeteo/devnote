import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { BlockMenuRow } from "./BlockMenuRow.js";
import type { BlockCatalogItem } from "./block-catalog.js";
import type { SuggestionMenuHandle, SuggestionMenuProps } from "./suggestion-menu.js";
import { editorText } from "./messages/index.js";

export type SlashMenuProps = SuggestionMenuProps<BlockCatalogItem>;
export type SlashMenuHandle = SuggestionMenuHandle<BlockCatalogItem>;

/** 삽입 메뉴. 편집기 포커스를 그대로 둔 채 키보드로 고른다. */
export const SlashMenu = forwardRef<SlashMenuHandle, SlashMenuProps>(function SlashMenu({ items, command }, ref) {
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setActive(0), [items]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useImperativeHandle(ref, () => ({
    items,
    onKeyDown(event) {
      if (items.length === 0) return false;
      if (event.key === "ArrowDown") {
        setActive((index) => (index + 1) % items.length);
        return true;
      }
      if (event.key === "ArrowUp") {
        setActive((index) => (index - 1 + items.length) % items.length);
        return true;
      }
      if (event.key === "Enter") {
        const item = items[active];
        if (item !== undefined) command(item);
        return true;
      }
      return false;
    },
  }));

  const text = editorText();
  return (
    <div className="slash-menu" role="listbox" aria-label={text.insert} ref={listRef} onMouseDown={(event) => event.preventDefault()}>
      <div className="slash-menu-title">{text.insert}</div>
      {items.length === 0 && <div className="slash-menu-empty">{text.noMatchingBlocks}</div>}
      {items.map((item, index) => (
        <BlockMenuRow key={item.id} item={item} role="option" active={index === active} onHover={() => setActive(index)} onPick={() => command(item)} />
      ))}
      <div className="slash-menu-footer">
        <span>
          <kbd>↑↓</kbd> {text.navigate}
        </span>
        <span>
          <kbd>↵</kbd> {text.insert}
        </span>
        <span>{text.typeToFilter}</span>
      </div>
    </div>
  );
});
