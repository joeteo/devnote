import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { BlockCatalogItem } from "./block-catalog.js";

export interface SlashMenuProps {
  readonly items: readonly BlockCatalogItem[];
  readonly command: (item: BlockCatalogItem) => void;
}

export interface SlashMenuHandle {
  /** 편집기에서 온 키. 메뉴가 처리했으면 true. */
  onKeyDown(event: KeyboardEvent): boolean;
}

/** 블록 삽입 메뉴. 편집기 포커스를 그대로 둔 채 키보드로 고른다. */
export const SlashMenu = forwardRef<SlashMenuHandle, SlashMenuProps>(function SlashMenu({ items, command }, ref) {
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setActive(0), [items]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useImperativeHandle(ref, () => ({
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

  return (
    <div className="slash-menu" role="listbox" aria-label="블록 삽입" ref={listRef} onMouseDown={(event) => event.preventDefault()}>
      <div className="slash-menu-title">블록 삽입</div>
      {items.length === 0 && <div className="slash-menu-empty">맞는 블록이 없습니다</div>}
      {items.map((item, index) => {
        const Icon = item.icon;
        return (
          <div
            key={item.id}
            role="option"
            aria-selected={index === active}
            className={index === active ? "slash-menu-item active" : "slash-menu-item"}
            onMouseEnter={() => setActive(index)}
            onClick={() => command(item)}
          >
            <span className="slash-menu-icon">
              <Icon size={15} aria-hidden />
            </span>
            <span className="slash-menu-text">
              <span className="slash-menu-name">{item.name}</span>
              <span className="slash-menu-description">{item.description}</span>
            </span>
            {item.hint !== undefined && <kbd>{item.hint}</kbd>}
          </div>
        );
      })}
      <div className="slash-menu-footer">
        <span>
          <kbd>↑↓</kbd> 이동
        </span>
        <span>
          <kbd>↵</kbd> 삽입
        </span>
        <span>글자를 이어 치면 걸러집니다</span>
      </div>
    </div>
  );
});
