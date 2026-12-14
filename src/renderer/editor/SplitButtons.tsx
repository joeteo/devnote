import { Columns2, Rows2 } from "lucide-react";
import { useWorkspaceStore, type SplitDirection } from "../shell/workspace-store.js";
import { editorText } from "./messages/index.js";

/** 툴바 줄 오른쪽 끝의 좌우·상하 분할 버튼. 지금 나뉜 방향이 눌려 보인다 */
export function SplitButtons({ split }: { readonly split: SplitDirection | null }) {
  const text = editorText();
  const buttons = [
    { direction: "right", label: text.splitRight, icon: <Columns2 size={15} aria-hidden /> },
    { direction: "below", label: text.splitDown, icon: <Rows2 size={15} aria-hidden /> },
  ] as const;
  return (
    <div className="split-buttons">
      {buttons.map(({ direction, label, icon }) => (
        <button
          key={direction}
          type="button"
          className={split === direction ? "toolbar-button active" : "toolbar-button"}
          aria-label={label}
          aria-pressed={split === direction}
          title={label}
          onClick={() => useWorkspaceStore.getState().toggleSplit(direction)}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}
