import type { MermaidWysiwygEditor } from "@visimer/core";
import { RotateCw } from "lucide-react";

/**
 * 상태를 눌렀을 때 Visimer 메뉴에 더하는 버튼: 시작 상태·끝 상태(켜고 끄기)·자기 전이.
 * 모두 Visimer 동작(연결·전이 지우기)으로 한다. 시작·끝은 [*] 와의 전이다.
 */

interface Transition {
  readonly entityId: string;
  readonly source: string;
  readonly target: string;
}

interface StateInfo {
  readonly parent?: string | null;
  readonly stereotype?: string | null;
}

interface StateGraph {
  readonly transitions: readonly Transition[];
  readonly stateById: ReadonlyMap<string, StateInfo>;
}

const START = "[*]";

function graphOf(editor: MermaidWysiwygEditor): StateGraph | null {
  return ((editor.result as unknown as { state?: StateGraph | null }).state ?? null);
}

/** 분기(choice)·병렬 같은 특수 상태가 아닌 보통 상태인지 */
export function isPlainState(editor: MermaidWysiwygEditor, stateId: string): boolean {
  const state = graphOf(editor)?.stateById.get(stateId);
  return state !== undefined && (state.stereotype ?? null) === null;
}

export function StateActions({ editor, stateId }: { readonly editor: MermaidWysiwygEditor; readonly stateId: string }) {
  const graph = graphOf(editor);
  if (graph === null) return null;
  const level = graph.stateById.get(stateId)?.parent ?? null;
  const start = graph.transitions.find((t) => t.source === START && t.target === stateId);
  const end = graph.transitions.find((t) => t.source === stateId && t.target === START);

  const toggleStart = (): void => {
    if (start !== undefined) {
      editor.dispatch({ type: "st.deleteTransition", transId: start.entityId }, "canvas");
      return;
    }
    // 시작은 한 단계에 하나다. 같은 단계의 다른 시작을 옮겨 온다
    for (const other of graph.transitions) {
      if (other.source === START && (graph.stateById.get(other.target)?.parent ?? null) === level) {
        editor.dispatch({ type: "st.deleteTransition", transId: other.entityId }, "canvas");
      }
    }
    editor.dispatch({ type: "st.connect", source: START, target: stateId }, "canvas");
  };

  const toggleEnd = (): void => {
    if (end !== undefined) editor.dispatch({ type: "st.deleteTransition", transId: end.entityId }, "canvas");
    else editor.dispatch({ type: "st.connect", source: stateId, target: START }, "canvas");
  };

  return (
    <span className="diagram-state-actions">
      <button type="button" className="mw-popover-btn" title="시작 상태" aria-label="시작 상태" aria-pressed={start !== undefined} onClick={toggleStart}>
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <circle cx="12" cy="12" r="5.5" fill="currentColor" />
        </svg>
      </button>
      <button type="button" className="mw-popover-btn" title="끝 상태" aria-label="끝 상태" aria-pressed={end !== undefined} onClick={toggleEnd}>
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="12" cy="12" r="4.5" fill="currentColor" />
        </svg>
      </button>
      <button
        type="button"
        className="mw-popover-btn"
        title="자기 전이"
        aria-label="자기 전이"
        onClick={() => editor.dispatch({ type: "st.connect", source: stateId, target: stateId, label: "이벤트" }, "canvas")}
      >
        <RotateCw size={15} aria-hidden />
      </button>
    </span>
  );
}
