import type { Mermaid } from "mermaid";
import { MermaidWysiwyg, type MermaidCanvasView, type MermaidWysiwygEditor } from "@visimer/react";
import type { Tool } from "@visimer/dom";
import type { ShapeId } from "@visimer/core";
import { ArrowDown, ArrowRight, Check, Code2, ListOrdered, ListPlus, MousePointer2, Redo2, Spline, Undo2, UserPlus } from "lucide-react";
import { SelectMenu } from "../ui/SelectMenu.js";
import { useMemo, useCallback, useEffect, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import { diagramKindOf, type DiagramKindId } from "@shared/diagram/diagram-kinds.js";
import { accentOf, accentTargetOfEntity, withAccent, type Accent, type AccentTarget } from "./diagram-accent.js";
import { DIAGRAM_ACCENTS, DIAGRAM_EDITOR_CONFIG } from "./diagram-theme.js";
import { loadMermaid, pauseRenders } from "./mermaid-render.js";
import { AccentPicker } from "./AccentPicker.js";
import { usePopoverSlot } from "./popover-slot.js";
import { deleteTogether } from "./delete-together.js";
import { closePlusMenuOnOutsideClick } from "./plus-menu.js";
import { keepSelectionOnReverse } from "./reverse-selection.js";
import { shapeIcon } from "./shape-icons.js";
import { localizeVisimer } from "./visimer-adapter.js";
import { useCodeHistory } from "./code-history.js";
import { WaveDromPreview } from "./WaveDromPreview.js";
import { FieldPanel } from "./fields/FieldPanel.js";
import type { FieldEdit } from "./fields/field-document.js";
import { PacketFields } from "./fields/packet-fields.js";
import { REGISTER_WIDTHS, RegisterFields, registerFieldSpans } from "./fields/register-fields.js";
import { DiagramCode } from "./DiagramCode.js";
import { FieldPanelAnchor } from "./fields/FieldPanelAnchor.js";
import { editableWaves, paintedWave, withWave } from "./fields/timing-waves.js";
import { selectPacketFieldsByBlock } from "./fields/packet-hits.js";
import { diagramEditorText, type DiagramEditorLabel } from "./messages/index.js";
import "./diagram-editor.css";
import { shortcutLabel } from "../ui/shortcut-label.js";
import { QuitEditorDialog, type QuitEditorChoice } from "../ui/QuitEditorDialog.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/**
 * 다이어그램 편집 화면(설계서 9.5절). Mermaid 는 Visimer 캔버스 위에서 고치면 코드가 바뀐다. WaveDrom 은 코드로 쓰고 그림으로 본다.
 * 패킷·레지스터는 고른 필드를 필드 창으로 고친다.
 * 닫을 때([완료]·Ctrl+Enter·물러날 것이 없을 때의 Esc·창 닫기에서 [종료]) 코드를 넘긴다. 편집 화면 안의 되돌리기는 화면 안에서만 돈다.
 */

interface DiagramEditorProps {
  readonly source: string;
  readonly caption: string;
  readonly onDone: (source: string) => void;
}

/** lucide 아이콘이나 도형 아이콘 */
type ButtonIcon = ComponentType<{ readonly size?: number }>;

interface AddButton {
  /** 단추 이름. 새로 넣는 도형의 글자도 된다 */
  readonly label: DiagramEditorLabel;
  readonly icon: ButtonIcon;
  readonly run: (engine: Engine, code: string) => void;
}

interface Engine {
  readonly editor: MermaidWysiwygEditor;
  readonly view: MermaidCanvasView;
}

const ACCENT_COLOR = "#2563EB";

const addShape = (shape: ShapeId, label: DiagramEditorLabel, icon: ButtonIcon): AddButton => ({
  label,
  icon,
  run: ({ view }) => view.addNode(shape, diagramEditorText()[label]),
});

/** 패킷 코드를 고치고 고친 필드를 고른다 */
function applyPacketEdit(editor: MermaidWysiwygEditor, edit: FieldEdit): void {
  editor.setCode(edit.source);
  const line = edit.selected === null ? null : PacketFields.read(edit.source).lineOf(edit.selected);
  if (line === null) editor.clearSelection();
  else editor.setSelection([`item:${line}`]);
}

/** 마지막 필드 뒤에 이어지는 범위로 새 필드를 넣는다 */
function addPacketField({ editor }: Engine, code: string): void {
  const fields = PacketFields.read(code);
  applyPacketEdit(editor, fields.insertAfter(fields.fields.length - 1, diagramEditorText().newField, 8));
}

const ADD_BUTTONS: Readonly<Partial<Record<DiagramKindId, readonly AddButton[]>>> = {
  flowchart: [
    addShape("rect", "shapeProcess", shapeIcon("rect")),
    addShape("diamond", "shapeDiamond", shapeIcon("diamond")),
    addShape("stadium", "shapeStadium", shapeIcon("stadium")),
    addShape("cylinder", "shapeCylinder", shapeIcon("cylinder")),
    addShape("circle", "shapeCircle", shapeIcon("circle")),
  ],
  sequence: [{ label: "participant", icon: UserPlus, run: ({ editor }) => editor.dispatch({ type: "seq.addParticipant", name: diagramEditorText().newParticipant }) }],
  packet: [{ label: "field", icon: ListPlus, run: addPacketField }],
};

/** 흐름도의 배치 방향 */
function directionOf(code: string, kind: DiagramKindId): "TD" | "LR" | null {
  if (kind !== "flowchart") return null;
  return /^\s*(?:flowchart|graph)\s+(LR|RL)\b/m.test(code) ? "LR" : "TD";
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || (target instanceof HTMLElement && target.isContentEditable);
}

export function DiagramEditor({ source, caption, onDone }: DiagramEditorProps) {
  useRestoreFocus();
  const [mermaid, setMermaid] = useState<Mermaid | null>(null);
  const [code, setCode] = useState(source);
  const [tool, setTool] = useState<Tool>("select");
  // 그림 위 편집이 없는 종류(상태도·클래스도 등 AI 가 만든 것)는 코드 칸을 펼친 채 연다. 코드로 쓰는 그림(WaveDrom)은 코드 칸이 늘 있다
  const [codeOpen, setCodeOpen] = useState(() => diagramKindOf(source) === null);
  const history = useCodeHistory(code, setCode);
  /** 레지스터에서 고른 필드. 패킷은 Visimer 의 선택에서 읽는다 */
  const [registerField, setRegisterField] = useState<number | null>(null);
  const [selection, setSelection] = useState<readonly string[]>([]);
  /** 블록 다이어그램에서 누른 칸 id. Visimer 는 줄 단위로 고르므로 그림에서 직접 찾는다 */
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

  // 편집 화면이 열린 채 창을 닫으려 하면(X·Alt+F4) 늘 묻는다. 종료하면 고친 것을 노트에 넣고 닫는다([완료]와 같다)
  const [askClose, setAskClose] = useState<{ readonly changed: boolean; readonly answer: (choice: QuitEditorChoice) => void } | null>(null);
  const askingClose = useRef(false);
  useEffect(
    () =>
      window.devnote.app.onBeforeClose(async () => {
        askingClose.current = true;
        const choice = await new Promise<QuitEditorChoice>((resolve) => setAskClose({ changed: codeRef.current !== source, answer: resolve }));
        askingClose.current = false;
        setAskClose(null);
        if (choice === "cancel") return false;
        // 노트 저장은 묻는 동안 이미 끝났다. 넣은 다이어그램을 닫기 전에 저장한다
        finish();
        await flushAllPendingSaves();
        return true;
      }),
    [finish, source],
  );

  // Visimer 는 캔버스 밖을 누르면(문서 캡처 단계) 고른 것을 푼다. 강조 막대는 고른 도형에 칠하므로 그보다 먼저(창 캡처 단계) 막는다
  useEffect(() => {
    const keepSelection = (event: PointerEvent): void => {
      if (event.target instanceof Element && event.target.closest(".diagram-popover-picker, .diagram-field-panel") !== null) event.stopPropagation();
    };
    window.addEventListener("pointerdown", keepSelection, true);
    return () => window.removeEventListener("pointerdown", keepSelection, true);
  }, []);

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

  const waveDrom = diagramEngineOf(code) === "wavedrom";
  // WaveDrom 으로 바뀌면 Visimer 캔버스가 내려가 그 편집기는 더 쓰지 않는다
  const visimer = waveDrom ? null : engine;
  const popoverSlot = usePopoverSlot(canvasRef, visimer !== null);
  const kind = diagramKindOf(code);

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas === null || visimer === null || kind?.id !== "packet" ? undefined : selectPacketFieldsByBlock(canvas);
  }, [visimer, kind?.id]);

  // 고른 필드: 패킷은 Visimer 가 고른 줄(item:줄 번호), 레지스터는 그림에서 누른 칸
  const fieldDoc = kind?.id === "packet" ? PacketFields.read(code) : kind?.id === "register" ? RegisterFields.read(code) : null;
  const packetLine = kind?.id === "packet" && selection.length === 1 && selection[0]?.startsWith("item:") === true ? Number(selection[0].slice(5)) : null;
  const selectedField = fieldDoc instanceof PacketFields ? (packetLine === null ? null : fieldDoc.indexOfLine(packetLine)) : fieldDoc === null ? null : registerField;
  const field = selectedField === null ? undefined : fieldDoc?.fields[selectedField];
  const applyFieldEdit = (edit: FieldEdit | null): void => {
    if (edit === null) return;
    if (fieldDoc instanceof PacketFields) {
      if (visimer !== null) applyPacketEdit(visimer.editor, edit);
      return;
    }
    history.record(edit.source, false);
    setRegisterField(edit.selected);
  };
  const direction = kind === null ? null : directionOf(code, kind.id);
  const target: AccentTarget | null = selection.length === 1 ? accentTargetOfEntity(selection[0] ?? "") : null;
  const currentAccent = target === null ? null : accentOf(code, target);
  const paint = (accent: Accent | null): void => {
    if (engine === null || target === null) return;
    engine.editor.setCode(withAccent(code, target, accent));
  };

  const setDirection = (next: "TD" | "LR"): void => {
    if (engine === null || kind === null) return;
    if (kind.id === "flowchart") engine.editor.dispatch({ type: "setDirection", direction: next });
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
    // 종료를 묻는 동안의 키는 묻는 창이, 고르기 목록이 열려 있으면 그 목록이 받는다
    if (askingClose.current || document.querySelector(".select-menu") !== null) return;
    // WaveDrom 의 되돌리기는 코드 칸 안에서도 앱 기록으로 한다
    if (waveDrom && (event.ctrlKey || event.metaKey) && !event.altKey && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key.toLowerCase() === "y" || event.shiftKey) history.redo();
      else history.undo();
      return;
    }
    // 고른 필드: Alt+↑/↓ 로 옮기고 Del 로 지운다(범위는 다시 매긴다)
    if (fieldDoc !== null && selectedField !== null && field !== undefined && !(event.target instanceof HTMLTextAreaElement)) {
      if (fieldDoc instanceof PacketFields && event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        event.preventDefault();
        event.stopPropagation();
        applyFieldEdit(fieldDoc.move(selectedField, event.key === "ArrowUp" ? -1 : 1));
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && !isTyping(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        applyFieldEdit(fieldDoc.remove(selectedField));
        return;
      }
    }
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
    // 여러 개를 지우면 되돌리기 한 번에 모두 돌아오게 한 번에 지운다(하나는 Visimer 가 그대로 지운다)
    if ((event.key === "Delete" || event.key === "Backspace") && !isTyping(event.target) && engine !== null && deleteTogether(engine.editor)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key !== "Escape" || isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (waveDrom) {
      event.preventDefault();
      if (registerField !== null) setRegisterField(null);
      else finish();
    } else if (tool === "connect") chooseTool("select");
    // 고른 것은 Visimer 에서 바로 읽는다. 이름을 바꿔 id 가 바뀌면 Visimer 는 알리지 않고 고르기를 풀어 앱의 기억이 남는다
    else if ((engine?.editor.selection.length ?? 0) > 0) {
      engine?.editor.clearSelection("canvas");
      setSelection([]);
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

  const text = diagramEditorText();
  const title = kind?.name ?? text.diagram;
  /** 필드 창에서 커서를 둘 칸. n 이 바뀔 때마다 그 칸으로 간다 */
  const [focusPart, setFocusPart] = useState<{ readonly part: "name" | "access"; readonly n: number } | undefined>(undefined);
  const focusOn = (part: "name" | "access"): void => setFocusPart((current) => ({ part, n: (current?.n ?? 0) + 1 }));
  const registerDoc = fieldDoc instanceof RegisterFields ? fieldDoc : null;
  const timingWaves = useMemo(() => (kind?.id === "timing" ? editableWaves(code) : new Map<number, string>()), [kind?.id, code]);
  const placedField = registerDoc === null || selectedField === null ? undefined : registerDoc.placed[selectedField];
  /** 레지스터 필드를 만들거나 고른 뒤 이름 칸으로 들어간다 */
  const nameField = (edit: FieldEdit | null): void => {
    if (edit === null) return;
    applyFieldEdit(edit);
    focusOn("name");
  };
  const fieldPanel =
    fieldDoc === null || selectedField === null || field === undefined ? null : (
      <FieldPanel
        key={`${selectedField}:${field.name}:${field.size}:${field.reserved}:${placedField?.lsb ?? ""}`}
        field={field}
        focusName={focusPart?.part === "name" ? focusPart.n : undefined}
        focusAccess={focusPart?.part === "access" ? focusPart.n : undefined}
        onRename={(name) => applyFieldEdit(fieldDoc.rename(selectedField, name))}
        onRemove={() => applyFieldEdit(fieldDoc.remove(selectedField))}
        packet={
          fieldDoc instanceof PacketFields
            ? {
                canMoveEarlier: selectedField > 0,
                canMoveLater: selectedField < fieldDoc.fields.length - 1,
                onResize: (size) => applyFieldEdit(fieldDoc.resize(selectedField, size)),
                onMove: (delta) => applyFieldEdit(fieldDoc.move(selectedField, delta)),
                onInsertAfter: () => applyFieldEdit(fieldDoc.insertAfter(selectedField, text.newField, 8)),
              }
            : undefined
        }
        register={
          registerDoc !== null && placedField !== undefined
            ? {
                msb: placedField.msb,
                lsb: placedField.lsb,
                onRange: (msb, lsb) => {
                  const edit = registerDoc.setRange(selectedField, msb, lsb);
                  applyFieldEdit(edit);
                  return edit !== null;
                },
                access: registerDoc.access(selectedField),
                onAccess: (access) => applyFieldEdit(registerDoc.setAccess(selectedField, access)),
              }
            : undefined
        }
      />
    );
  const canUndo = waveDrom ? history.canUndo : visimer?.editor.canUndo === true;
  const canRedo = waveDrom ? history.canRedo : visimer?.editor.canRedo === true;
  return (
    <div ref={rootRef} className="diagram-editor" role="dialog" aria-label={text.editDiagram} tabIndex={-1} onKeyDown={onKeyDown}>
      {askClose !== null && <QuitEditorDialog message={askClose.changed ? text.quitSavesEdits : text.quitEditorOpen} onChoose={askClose.answer} />}
      <div className="diagram-editor-bar">
        <div className="diagram-editor-history">
          <button type="button" className="diagram-editor-icon" aria-label={text.undo} title={text.undoWithShortcut(shortcutLabel("Ctrl+Z"))} disabled={!canUndo} onClick={() => (waveDrom ? history.undo() : visimer?.editor.undo())}>
            <Undo2 size={15} aria-hidden />
          </button>
          <button type="button" className="diagram-editor-icon" aria-label={text.redo} title={text.redoWithShortcut(shortcutLabel("Ctrl+Shift+Z"))} disabled={!canRedo} onClick={() => (waveDrom ? history.redo() : visimer?.editor.redo())}>
            <Redo2 size={15} aria-hidden />
          </button>
        </div>
        <div className="diagram-editor-title">
          <span>{title}</span>
          {caption !== "" && <span className="diagram-editor-caption">{caption}</span>}
        </div>
        {!waveDrom && (
          <button type="button" className={codeOpen ? "diagram-editor-toggle active" : "diagram-editor-toggle"} aria-pressed={codeOpen} onClick={() => setCodeOpen((open) => !open)}>
            <Code2 size={14} aria-hidden />
            {text.code}
          </button>
        )}
        <button type="button" className="diagram-editor-done" title={text.doneWithShortcut(shortcutLabel("Ctrl+Enter"))} onClick={finish}>
          <Check size={14} aria-hidden />
          {text.done}
          <kbd>Esc</kbd>
        </button>
      </div>
      <div className="diagram-editor-body">
        {waveDrom && (
          <div className="diagram-stage">
            <WaveDromPreview
              code={code}
              register={kind?.id === "register"}
              selected={registerField}
              onSelect={(index, part) => {
                setRegisterField(index);
                // 엑셀처럼 고르면 바로 친다: 칸은 이름, 접근 글자는 접근
                if (index !== null) focusOn(part ?? "name");
              }}
              onCreate={(lsb, msb) => nameField(registerDoc?.createField(lsb, msb) ?? null)}
              onDoubleClick={(index, bit) => {
                const placed = registerDoc?.placed[index];
                if (placed === undefined) return;
                if (placed.field.reserved) nameField(registerDoc?.createField(bit, bit) ?? null);
                else {
                  setRegisterField(index);
                  focusOn("name");
                }
              }}
              timingWaves={timingWaves}
              onPaint={(lane, from, to, value) => {
                const wave = timingWaves.get(lane);
                const next = wave === undefined ? null : withWave(code, lane, paintedWave(wave, from, to, value));
                if (next !== null && next !== code) history.record(next, false);
              }}
              panel={fieldPanel}
              toolbar={
                registerDoc === null ? (
                  timingWaves.size === 0 ? undefined : (
                    <div className="wavedrom-toolbar" role="toolbar" aria-label={text.tools}>
                      <span className="wavedrom-hint">{text.paintTiming}</span>
                    </div>
                  )
                ) : (
                  <div className="wavedrom-toolbar" role="toolbar" aria-label={text.tools}>
                    <SelectMenu
                      label={text.registerWidth}
                      title={text.registerWidth}
                      value={registerDoc.width}
                      options={[...new Set([...REGISTER_WIDTHS, registerDoc.width])]
                        .sort((a, b) => a - b)
                        .map((bits) => ({ value: bits, label: text.widthBits(bits) }))}
                      triggerClassName="wavedrom-width"
                      menuWidth={96}
                      onChange={(bits) => applyFieldEdit(registerDoc.setWidth(bits))}
                    />
                    <span className="wavedrom-hint">{text.dragToCreate}</span>
                  </div>
                )
              }
            />
          </div>
        )}
        {!waveDrom && (
        <>
        <div className="diagram-tool-rail" role="toolbar" aria-label={text.tools} aria-orientation="vertical">
          <button type="button" aria-label={text.select} title={text.selectWithShortcut} aria-pressed={tool === "select"} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseTool("select")}>
            <MousePointer2 size={17} aria-hidden />
          </button>
          {kind?.id === "flowchart" && (
            <button type="button" aria-label={text.connect} title={text.connectWithShortcut} aria-pressed={tool === "connect"} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseTool("connect")}>
              <Spline size={17} aria-hidden />
            </button>
          )}
          {kind !== null && <span className="diagram-tool-divider" aria-hidden />}
          {kind !== null &&
            (ADD_BUTTONS[kind.id] ?? []).map((button) => (
              <button
                key={button.label}
                type="button"
                aria-label={text.insertItem(text[button.label])}
                title={text.insertItem(text[button.label])}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => visimer !== null && button.run(visimer, code)}
              >
                <button.icon size={17} aria-hidden />
              </button>
            ))}
          {direction !== null && (
            <>
              <span className="diagram-tool-divider" aria-hidden />
              <button type="button" aria-label={text.topToBottom} title={text.topToBottom} aria-pressed={direction === "TD"} onMouseDown={(event) => event.preventDefault()} onClick={() => setDirection("TD")}>
                <ArrowDown size={17} aria-hidden />
              </button>
              <button type="button" aria-label={text.leftToRight} title={text.leftToRight} aria-pressed={direction === "LR"} onMouseDown={(event) => event.preventDefault()} onClick={() => setDirection("LR")}>
                <ArrowRight size={17} aria-hidden />
              </button>
            </>
          )}
          {kind?.id === "sequence" && (
            <>
              <span className="diagram-tool-divider" aria-hidden />
              <button
                type="button"
                aria-label={text.numberMessages}
                title={text.numberMessagesTitle}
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
          <div ref={canvasRef} className={kind?.id === "packet" ? "diagram-canvas is-packet" : "diagram-canvas"}>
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
          {fieldPanel !== null && packetLine !== null && (
            <FieldPanelAnchor canvasRef={canvasRef} entity={`item:${packetLine}`}>
              {fieldPanel}
            </FieldPanelAnchor>
          )}
        </div>
        {popoverSlot !== null &&
          createPortal(
            <>
              {target !== null && <AccentPicker current={currentAccent} onPick={paint} />}
            </>,
            popoverSlot,
          )}
        </>
        )}
        {(codeOpen || waveDrom) && (
          <DiagramCode
            label={waveDrom ? text.waveDromCode : text.mermaidCode}
            value={code}
            highlight={registerDoc === null || registerField === null ? null : (registerFieldSpans(code)?.[registerField] ?? null)}
            onChange={(next) => (waveDrom ? history.record(next, true) : setCode(next))}
          />
        )}
      </div>
    </div>
  );
}
