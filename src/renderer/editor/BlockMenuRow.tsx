import type { BlockCatalogItem } from "./block-catalog.js";
import { shortcutHint } from "../ui/shortcut-label.js";

/** 삽입 메뉴의 한 줄(아이콘·이름·설명·메뉴 없이 넣는 방법). `/` 메뉴와 툴바 `+ 삽입` 이 같이 쓴다. */
export function BlockMenuRow({
  item,
  role,
  active = false,
  onHover,
  onPick,
}: {
  readonly item: BlockCatalogItem;
  /** `/` 메뉴는 키보드로 고르는 목록(option), 툴바는 누르는 메뉴(menuitem) */
  readonly role: "option" | "menuitem";
  readonly active?: boolean;
  readonly onHover?: () => void;
  readonly onPick: () => void;
}) {
  const Icon = item.icon;
  return (
    <div
      role={role}
      aria-selected={role === "option" ? active : undefined}
      className={active ? "slash-menu-item active" : "slash-menu-item"}
      onMouseEnter={onHover}
      onClick={onPick}
    >
      <span className="slash-menu-icon">
        <Icon size={15} aria-hidden />
      </span>
      <span className="slash-menu-text">
        <span className="slash-menu-name">{item.name}</span>
        <span className="slash-menu-description">{item.description}</span>
      </span>
      {item.hint !== undefined && <kbd>{shortcutHint(item.hint)}</kbd>}
    </div>
  );
}
