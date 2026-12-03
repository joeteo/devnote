import type { Mermaid } from "mermaid";
import { MermaidWysiwyg, type MermaidCanvasView, type MermaidWysiwygEditor } from "@visimer/react";
import type { Tool } from "@visimer/dom";
import type { ShapeId } from "@visimer/core";
import { ArrowDown, ArrowRight, Check, Code2, ListOrdered, MousePointer2, Plus, Redo2, Spline, Undo2, UserPlus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { diagramKindOf, type DiagramKindId } from "@shared/diagram/diagram-kinds.js";
import { accentOf, accentTargetOfEntity, blockIdOfNode, withAccent, type Accent, type AccentTarget } from "./diagram-accent.js";
import { DIAGRAM_ACCENTS, DIAGRAM_EDITOR_CONFIG } from "./diagram-theme.js";
import { loadMermaid, pauseRenders } from "./mermaid-render.js";
import { AccentPicker } from "./AccentPicker.js";
import { FragmentAction } from "./FragmentAction.js";
import { StateActions, isPlainState } from "./StateActions.js";
import { usePopoverSlot } from "./popover-slot.js";
import { closePlusMenuOnOutsideClick } from "./plus-menu.js";
import { keepSelectionOnReverse } from "./reverse-selection.js";
import { shapeIcon } from "./shape-icons.js";
import { localizeVisimer } from "./visimer-adapter.js";
import "./diagram-editor.css";

/**
 * 다이어그램 편집 화면(설계서 9.5절). Visimer 캔버스 위에서 고치면 Mermaid 코드가 바뀐다.
 * 닫을 때([완료]·Ctrl+Enter·물러날 것이 없을 때의 Esc·창 닫기) 코드를 넘긴다. 편집 화면 안의 되돌리기는 화면 안에서만 돈다.
 */

interface DiagramEditorProps {
  readonly source: string;
  readonly caption: string;
  readonly onDone: (source: string) => void;
}

/** lucide 아이콘이나 도형 아이콘 */
type ButtonIcon = ComponentType<{ readonly size?: number }>;

interface AddButton {
  readonly label: string;
  readonly icon: ButtonIcon;
  readonly run: (engine: Engine, code: string) => void;
}

interface Engine {
  readonly editor: MermaidWysiwygEditor;
  readonly view: MermaidCanvasView;
}

const ACCENT_COLOR = "#2563EB";

const addShape = (shape: ShapeId, label: string, icon: ButtonIcon): AddButton => ({
  label,
  icon,
  run: ({ view }) => view.addNode(shape, label),
});

/** 쓰지 않은 id: 접두어 뒤에 번호 */
function freshId(code: string, prefix: string): string {
  for (let number = 1; ; number += 1) {
    const id = `${prefix}${number}`;
    if (!new RegExp(`\\b${id}\\b`).test(code)) return id;
  }
}

/** 패킷의 다음 칸: 마지막 비트 뒤로 8비트 */
function nextPacketField(code: string): string {
  const ends = [...code.matchAll(/^\s*(\d+)(?:-(\d+))?\s*:/gm)].map((match) => Number(match[2] ?? match[1]));
  const start = ends.length === 0 ? 0 : Math.max(...ends) + 1;
  return `  ${start}-${start + 7}: "새 필드"`;
}

const ADD_BUTTONS: Readonly<Record<DiagramKindId, readonly AddButton[]>> = {
  flowchart: [
    addShape("rect", "처리", shapeIcon("rect")),
    addShape("diamond", "판단", shapeIcon("diamond")),
    addShape("stadium", "시작·끝", shapeIcon("stadium")),
    addShape("cylinder", "저장소", shapeIcon("cylinder")),
    addShape("circle", "원", shapeIcon("circle")),
  ],
  state: [
    { label: "상태", icon: shapeIcon("round"), run: ({ editor }, code) => editor.dispatch({ type: "st.addState", id: freshId(code, "S"), label: "새 상태" }) },
    {
      // 분기(choice): 상태를 넣고 종류를 정한다. 조건은 나가는 전이 글자에 [조건] 으로 적는다
      label: "분기",
      icon: shapeIcon("diamond"),
      run: ({ editor }, code) => {
        const id = freshId(code, "C");
        editor.dispatch({ type: "st.addState", id });
        editor.dispatch({ type: "st.setStateType", id, stype: "choice" });
      },
    },
  ],
  sequence: [{ label: "참여자", icon: UserPlus, run: ({ editor }) => editor.dispatch({ type: "seq.addParticipant", name: "새 참여자" }) }],
  packet: [{ label: "필드", icon: Plus, run: ({ editor }, code) => editor.dispatch({ type: "li.addItem", text: nextPacketField(code) }) }],
  block: [{ label: "칸", icon: Plus, run: ({ editor }, code) => editor.dispatch({ type: "li.addItem", text: `  ${freshId(code, "B")}["새 칸"]` }) }],
};

/** 시퀀스의 메시지(메모가 아닌)인지 */
function isMessageEvent(editor: MermaidWysiwygEditor, entityId: string): boolean {
  if (!entityId.startsWith("event:")) return false;
  const sequence = (editor.result as unknown as { sequence?: { events: readonly { entityId: string; kind: string }[] } | null }).sequence;
  return sequence?.events.some((event) => event.entityId === entityId && event.kind === "message") === true;
}

/** 흐름도·상태의 배치 방향 */
function directionOf(code: string, kind: DiagramKindId): "TD" | "LR" | null {
  if (kind === "flowchart") return /^\s*(?:flowchart|graph)\s+(LR|RL)\b/m.test(code) ? "LR" : "TD";
  if (kind === "state") return /^\s*direction\s+(LR|RL)\s*$/m.test(code) ? "LR" : "TD";
  return null;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || (target instanceof HTMLElement && target.isContentEditable);
}

export function DiagramEditor({ source, caption, onDone }: DiagramEditorProps) {
  const [mermaid, setMermaid] = useState<Mermaid | null>(null);
  const [code, setCode] = useState(source);
  const [tool, setTool] = useState<Tool>("select");
  const [codeOpen, setCodeOpen] = useState(false);
  const [selection, setSelection] = useState<readonly string[]>([]);
  /** 블록 다이어그램에서 누른 칸 id. Visimer 는 줄 단위로 고르므로 그림에서 직접 찾는다 */
  const [blockPick, setBlockPick] = useState<string | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef(code);
  codeRef.current = code;

  // 노트 쪽 그리기를 멈추고, 줄 선 것이 끝난 뒤 편집 화면을 그린다(Mermaid 설정을 함께 쓴다)
  useEffect(() => {
    const pause = pauseRenders();
    let open = true;
    void pause.ready.then(loadMermaid).then((loaded) => {
      if (open) setMermaid(loaded);
    });
    return () => {
      open = false;
      pause.resume();
    };
  }, []);

  const finish = useCallback(() => onDone(codeRef.current), [onDone]);

  // 편집 화면이 열린 채 창을 닫으면 고친 것을 노트에 넣고 닫는다([완료]와 같다)
  useEffect(
    () =>
      window.devnote.app.onBeforeClose(async () => {
        finish();
        return true;
      }),
    [finish],
  );

  // Visimer 는 캔버스 밖을 누르면(문서 캡처 단계) 고른 것을 푼다. 강조 막대는 고른 도형에 칠하므로 그보다 먼저(창 캡처 단계) 막는다
  useEffect(() => {
    const keepSelection = (event: PointerEvent): void => {
      if (event.target instanceof Element && event.target.closest(".diagram-popover-picker") !== null) event.stopPropagation();
    };
    window.addEventListener("pointerdown", keepSelection, true);
    return () => window.removeEventListener("pointerdown", keepSelection, true);
  }, []);

  // 블록 칸을 누르면 그 칸 id 를 기억한다(강조 막대가 칠할 대상)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (diagramKindOf(codeRef.current)?.id !== "block") return;
      const node = event.target instanceof Element ? event.target.closest("g.node") : null;
      setBlockPick(node === null ? null : blockIdOfNode(node.id, codeRef.current));
    };
    canvas.addEventListener("pointerdown", onPointerDown, true);
    return () => canvas.removeEventListener("pointerdown", onPointerDown, true);
  }, [mermaid]);

  useEffect(() => {
    rootRef.current?.focus();
    const canvas = canvasRef.current;
    return canvas === null ? undefined : localizeVisimer(canvas);
  }, [mermaid]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas === null || engine === null ? undefined : keepSelectionOnReverse(canvas, engine.editor);
  }, [engine]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas === null || engine === null ? undefined : closePlusMenuOnOutsideClick(canvas, engine.view);
  }, [engine]);

  const popoverSlot = usePopoverSlot(canvasRef, engine !== null);
  const kind = diagramKindOf(code);
  const direction = kind === null ? null : directionOf(code, kind.id);
  const target: AccentTarget | null =
    kind?.id === "block" ? (blockPick === null ? null : { via: "style", id: blockPick }) : selection.length === 1 ? accentTargetOfEntity(selection[0] ?? "") : null;
  const currentAccent = target === null ? null : accentOf(code, target);
  /** 고른 시퀀스 메시지의 줄 번호. 조각 버튼을 붙인다 */
  const selectedMessageLine =
    kind?.id === "sequence" && engine !== null && selection.length === 1 && isMessageEvent(engine.editor, selection[0] ?? "") ? Number((selection[0] ?? "").slice(6)) : null;
  /** 고른 보통 상태(분기 같은 특수 상태는 빼고). 시작·끝·자기 전이 버튼을 붙인다 */
  const selectedState =
    kind?.id === "state" && engine !== null && selection.length === 1 && selection[0]?.startsWith("state:") === true && isPlainState(engine.editor, selection[0].slice(6))
      ? selection[0].slice(6)
      : null;

  const paint = (accent: Accent | null): void => {
    if (engine === null || target === null) return;
    engine.editor.setCode(withAccent(code, target, accent));
  };

  const setDirection = (next: "TD" | "LR"): void => {
    if (engine === null || kind === null) return;
    if (kind.id === "flowchart") engine.editor.dispatch({ type: "setDirection", direction: next });
    // 상태도는 위→아래를 TB 로만 알아듣는다(TD 를 쓰면 "direction"·"TD" 를 상태로 그린다)
    else engine.editor.dispatch({ type: "st.setDirection", direction: next === "TD" ? "TB" : next });
  };

  const chooseTool = (next: Tool): void => {
    setTool(next);
    engine?.view.setTool(next);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    // 노트 편집기·명령 팔레트의 단축키가 받지 않게 여기서 멈춘다
    event.stopPropagation();
    if (isTyping(event.target) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "v" || event.key === "V") chooseTool("select");
    else if (event.key === "c" || event.key === "C") chooseTool("connect");
  };

  // 닫기 키는 창에서 Visimer 보다 앞(캡처 단계)에 받는다. Visimer 는 고른 것이 있으면 Enter 로 글자 고치기를 열고 Esc 로 선택을 먼저 푼다.
  // 메뉴 버튼이 다시 그려지면 초점이 편집 화면 밖으로 빠지므로 편집 화면이 아니라 창에서 받는다.
  // Ctrl+Enter 는 닫는다. Esc 는 한 단계씩 물러난다: 글자 고치기 마치기(친 글자는 남긴다) → 연결 도구 → 선택 풀기 → 닫기([완료]와 같다)
  const closeKeys = useRef<(event: KeyboardEvent) => void>(() => {});
  closeKeys.current = (event: KeyboardEvent): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      finish();
      return;
    }
    if (event.key === "Escape" && event.target instanceof HTMLElement && event.target.isContentEditable && canvasRef.current?.contains(event.target) === true) {
      // Visimer 는 Esc 로 글자 고치기를 버린다. 앱에서는 Esc 로 마쳐도 친 글자를 남긴다(이미지 편집기 글상자와 같다). 초점을 빼면 Visimer 가 확정한다
      event.preventDefault();
      event.stopPropagation();
      event.target.blur();
      return;
    }
    if (event.key !== "Escape" || isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (tool === "connect") chooseTool("select");
    // 고른 것은 Visimer 에서 바로 읽는다. 이름을 바꿔 id 가 바뀌면 Visimer 는 알리지 않고 고르기를 풀어 앱의 기억이 남는다
    else if ((engine?.editor.selection.length ?? 0) > 0 || blockPick !== null) {
      engine?.editor.clearSelection("canvas");
      setSelection([]);
      setBlockPick(null);
    } else {
      event.preventDefault();
      finish();
    }
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => closeKeys.current(event);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  const title = kind?.name ?? "다이어그램";
  return (
    <div ref={rootRef} className="diagram-editor" role="dialog" aria-label="다이어그램 편집" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="diagram-editor-bar">
        <div className="diagram-editor-history">
          <button type="button" className="diagram-editor-icon" aria-label="되돌리기" title="되돌리기 (Ctrl+Z)" disabled={engine?.editor.canUndo !== true} onClick={() => engine?.editor.undo()}>
            <Undo2 size={15} aria-hidden />
          </button>
          <button type="button" className="diagram-editor-icon" aria-label="다시 실행" title="다시 실행 (Ctrl+Shift+Z)" disabled={engine?.editor.canRedo !== true} onClick={() => engine?.editor.redo()}>
            <Redo2 size={15} aria-hidden />
          </button>
        </div>
        <div className="diagram-editor-title">
          <span>{title}</span>
          {caption !== "" && <span className="diagram-editor-caption">{caption}</span>}
        </div>
        <button type="button" className={codeOpen ? "diagram-editor-toggle active" : "diagram-editor-toggle"} aria-pressed={codeOpen} onClick={() => setCodeOpen((open) => !open)}>
          <Code2 size={14} aria-hidden />
          코드
        </button>
        <button type="button" className="diagram-editor-done" title="완료 (Esc · Ctrl+Enter)" onClick={finish}>
          <Check size={14} aria-hidden />
          완료
          <kbd>Esc</kbd>
        </button>
      </div>
      <div className="diagram-editor-body">
        <div className="diagram-tool-rail" role="toolbar" aria-label="도구" aria-orientation="vertical">
          <button type="button" aria-label="선택" title="선택 (V)" aria-pressed={tool === "select"} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseTool("select")}>
            <MousePointer2 size={17} aria-hidden />
          </button>
          {kind !== null && kind.id !== "packet" && kind.id !== "block" && kind.id !== "sequence" && (
            <button type="button" aria-label="연결" title="연결 (C) · 선택 도구에서 Alt 를 누르고 끌어도 됩니다" aria-pressed={tool === "connect"} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseTool("connect")}>
              <Spline size={17} aria-hidden />
            </button>
          )}
          {kind !== null && <span className="diagram-tool-divider" aria-hidden />}
          {kind !== null &&
            ADD_BUTTONS[kind.id].map((button) => (
              <button
                key={button.label}
                type="button"
                aria-label={`${button.label} 넣기`}
                title={`${button.label} 넣기`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => engine !== null && button.run(engine, code)}
              >
                <button.icon size={17} aria-hidden />
              </button>
            ))}
          {direction !== null && (
            <>
              <span className="diagram-tool-divider" aria-hidden />
              <button type="button" aria-label="위에서 아래로" title="위에서 아래로" aria-pressed={direction === "TD"} onMouseDown={(event) => event.preventDefault()} onClick={() => setDirection("TD")}>
                <ArrowDown size={17} aria-hidden />
              </button>
              <button type="button" aria-label="왼쪽에서 오른쪽으로" title="왼쪽에서 오른쪽으로" aria-pressed={direction === "LR"} onMouseDown={(event) => event.preventDefault()} onClick={() => setDirection("LR")}>
                <ArrowRight size={17} aria-hidden />
              </button>
            </>
          )}
          {kind?.id === "sequence" && (
            <>
              <span className="diagram-tool-divider" aria-hidden />
              <button
                type="button"
                aria-label="번호 붙이기"
                title="메시지에 번호 붙이기"
                aria-pressed={/^\s*autonumber\b/m.test(code)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => engine?.editor.dispatch({ type: "seq.toggleAutonumber" })}
              >
                <ListOrdered size={17} aria-hidden />
              </button>
            </>
          )}
        </div>
        <div className="diagram-stage">
          <div ref={canvasRef} className="diagram-canvas">
            {mermaid !== null && (
              <MermaidWysiwyg
                code={code}
                onCodeChange={setCode}
                mermaid={mermaid}
                mermaidConfig={DIAGRAM_EDITOR_CONFIG as unknown as Record<string, unknown>}
                accentColor={ACCENT_COLOR}
                panZoom
                tool={tool}
                onSelectionChange={setSelection}
                onReady={(editor, view) => setEngine({ editor, view })}
                style={{ width: "100%", height: "100%" }}
              />
            )}
          </div>
        </div>
        {popoverSlot !== null &&
          createPortal(
            <>
              {target !== null && <AccentPicker current={currentAccent} onPick={paint} />}
              {selectedState !== null && engine !== null && <StateActions editor={engine.editor} stateId={selectedState} />}
              {selectedMessageLine !== null && engine !== null && (
                <FragmentAction code={code} lineIndex={selectedMessageLine} onChange={(next) => engine.editor.setCode(next)} />
              )}
            </>,
            popoverSlot,
          )}
        {codeOpen && (
          <textarea
            className="diagram-code"
            aria-label="Mermaid 코드"
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        )}
      </div>
    </div>
  );
}
