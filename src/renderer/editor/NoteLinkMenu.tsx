import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { NoteLinkCandidate } from "./note-link-services.js";
import type { SuggestionMenuHandle, SuggestionMenuProps } from "./suggestion-menu.js";

export interface NoteLinkMenuProps extends SuggestionMenuProps<NoteLinkCandidate> {
  readonly query: string;
}

export type NoteLinkMenuHandle = SuggestionMenuHandle<NoteLinkCandidate>;

/** 제목에서 검색어와 맞는 부분을 굵게 */
export function HighlightedTitle({ title, query }: { readonly title: string; readonly query: string }) {
  const needle = query.trim().toLowerCase();
  const start = needle === "" ? -1 : title.toLowerCase().indexOf(needle);
  if (start === -1) return <>{title}</>;
  return (
    <>
      {title.slice(0, start)}
      <strong>{title.slice(start, start + needle.length)}</strong>
      {title.slice(start + needle.length)}
    </>
  );
}

/** `[[` 노트 검색. 편집기 포커스를 그대로 둔 채 키보드로 고른다. */
export const NoteLinkMenu = forwardRef<NoteLinkMenuHandle, NoteLinkMenuProps>(function NoteLinkMenu({ items, query, command }, ref) {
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
      if (event.key === "Enter" || event.key === "Tab") {
        const item = items[active];
        if (item !== undefined) command(item);
        return true;
      }
      return false;
    },
  }));

  return (
    <div className="link-menu" role="listbox" aria-label="노트 링크" ref={listRef} onMouseDown={(event) => event.preventDefault()}>
      <div className="link-menu-title">노트 링크</div>
      {items.length === 0 && <div className="link-menu-empty">맞는 노트가 없습니다</div>}
      {items.map((item, index) => (
        <div
          key={item.id}
          role="option"
          aria-selected={index === active}
          className={index === active ? "link-menu-item active" : "link-menu-item"}
          onMouseEnter={() => setActive(index)}
          onClick={() => command(item)}
        >
          <span className="link-menu-name">
            <HighlightedTitle title={item.title} query={query} />
          </span>
          {item.trail !== "" && <span className="link-menu-trail">{item.trail}</span>}
        </div>
      ))}
      <div className="link-menu-footer">
        <span>
          <kbd>↑↓</kbd> 이동
        </span>
        <span>
          <kbd>↵</kbd> 연결
        </span>
        <span>
          <kbd>Esc</kbd> 닫기
        </span>
      </div>
    </div>
  );
});
