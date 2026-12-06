import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { CALLOUT_STYLES, calloutName, calloutStyleOf, type CalloutKind } from "./callout-kinds.js";
import { focusEditorNow } from "./focus-now.js";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { editorText } from "./messages/index.js";

function kindOptions(): readonly SelectOption<CalloutKind>[] {
  return CALLOUT_STYLES.map((style) => {
    const Icon = style.icon;
    return { value: style.kind, label: calloutName(style.kind), icon: <Icon size={14} aria-hidden style={{ color: `var(--callout-${style.kind})` }} /> };
  });
}

/** 콜아웃: 왼쪽 아이콘을 누르거나 안에서 Ctrl+Alt+L 로 종류 목록을 연다. 본문은 ProseMirror 가 편집한다. */
export function CalloutView({ node, updateAttributes, editor }: NodeViewProps) {
  const text = editorText();
  const current = calloutStyleOf(node.attrs["kind"]);
  const Icon = current.icon;
  return (
    <NodeViewWrapper className="callout" data-callout={current.kind}>
      <div className="callout-picker" contentEditable={false}>
        <SelectMenu
          label={text.calloutType}
          title={`${text.changeCalloutType(calloutName(current.kind))} (${shortcutLabel("Ctrl+Alt+L")})`}
          value={current.kind}
          options={kindOptions()}
          triggerClassName="callout-icon"
          chevron={false}
          menuWidth={120}
          face={<Icon size={16} strokeWidth={2} aria-hidden />}
          onChange={(kind) => updateAttributes({ kind })}
          onDone={() => focusEditorNow(editor)}
        />
      </div>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  );
}
