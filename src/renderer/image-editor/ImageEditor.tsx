import { ArrowLeft, Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PALETTE_ROWS, type Scene } from "@shared/scene/index.js";
import { assetUrl } from "@shared/ipc/contract.js";
import { commit, redo, startHistory, undo, type SceneHistory } from "./history.js";
import { drawScene } from "./render-scene.js";
import { SceneCanvas } from "./SceneCanvas.js";
import { loadToolSettings, saveToolSettings, type SettingsByTool } from "./settings-store.js";
import { ToolPanel } from "./ToolPanel.js";
import { ToolRail } from "./ToolRail.js";
import { LEVEL_COUNT, applySettings, levelKindOf, settingsOfShape, toolByKey, toolOfShape, type ToolId, type ToolSettings } from "./tools.js";
import "./image-editor.css";

export interface ImageEditorProps {
  readonly imageId: string;
  readonly caption: string;
  readonly scene: Scene;
  /** 바뀐 장면과 그 합성 결과를 저장한다. 실패하면 던진다. */
  readonly onSave: (scene: Scene, compositePng: Uint8Array) => Promise<void>;
  readonly onClose: () => void;
  readonly onError: (message: string, cause: unknown) => void;
}

async function loadOriginal(imageId: string): Promise<ImageBitmap> {
  const response = await fetch(assetUrl(imageId, "original.png"));
  if (!response.ok) throw new Error(`원본을 읽지 못했습니다 (${response.status})`);
  return createImageBitmap(await response.blob());
}

async function renderComposite(image: ImageBitmap, scene: Scene): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(1, 1);
  drawScene(canvas, image, scene);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * 이미지 편집 화면. 앱 상단 바 아래를 덮는다. 저장 버튼은 없다 — 나갈 때 바뀐 것이 있으면 저장한다.
 * 표시는 원본 좌표로 scene.json 에 남고, 노트에는 합성 결과가 보인다.
 */
export function ImageEditor({ imageId, caption, scene: initial, onSave, onClose, onError }: ImageEditorProps) {
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [history, setHistory] = useState<SceneHistory>(() => startHistory(initial));
  const [tool, setTool] = useState<ToolId>("rect");
  const [settings, setSettings] = useState<SettingsByTool>(loadToolSettings);
  const [selected, setSelected] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const scene = history.present;

  useEffect(() => {
    let cancelled = false;
    loadOriginal(imageId)
      .then((bitmap) => (cancelled ? bitmap.close() : setImage(bitmap)))
      .catch((cause: unknown) => {
        onError("이미지를 열지 못했습니다", cause);
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [imageId, onClose, onError]);

  useEffect(() => rootRef.current?.focus(), []);
  useEffect(() => saveToolSettings(settings), [settings]);

  const selectedShape = selected === null ? undefined : scene.shapes[selected];
  /** 패널이 보일 도구. 도형을 골랐으면 그 도형의 도구. */
  const panelTool: ToolId = selectedShape === undefined ? tool : toolOfShape(selectedShape.type);
  const panelSettings: ToolSettings = { ...settings[panelTool], ...(selectedShape === undefined ? {} : settingsOfShape(selectedShape, scene)) };

  const changeSettings = useCallback(
    (patch: Partial<ToolSettings>): void => {
      const next = { ...panelSettings, ...patch };
      setSettings((current) => ({ ...current, [panelTool]: next }));
      if (selected !== null && selectedShape !== undefined) {
        const shapes = scene.shapes.map((shape, index) => (index === selected ? applySettings(shape, next, scene) : shape));
        setHistory((current) => commit(current, { ...scene, shapes }));
      }
    },
    [panelSettings, panelTool, selected, selectedShape, scene],
  );

  const leave = useCallback(async (): Promise<void> => {
    if (saving) return;
    if (scene === initial || image === null) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSave(scene, await renderComposite(image, scene));
      onClose();
    } catch (cause) {
      onError("편집한 이미지를 저장하지 못했습니다", cause);
      setSaving(false);
    }
  }, [saving, scene, initial, image, onSave, onClose, onError]);

  const chooseTool = (next: ToolId): void => {
    setTool(next);
    setSelected(null);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const control = event.ctrlKey || event.metaKey;
    const key = event.key;
    if (control && key.toLowerCase() === "z") {
      setHistory((current) => (event.shiftKey ? redo(current) : undo(current)));
      setSelected(null);
    } else if (control && key.toLowerCase() === "y") {
      setHistory(redo);
      setSelected(null);
    } else if (key === "Escape") {
      if (selected !== null) setSelected(null);
      else void leave();
    } else if ((key === "Delete" || key === "Backspace") && selected !== null) {
      setHistory((current) => commit(current, { ...scene, shapes: scene.shapes.filter((_, index) => index !== selected) }));
      setSelected(null);
    } else if (!control && !event.altKey && /^[1-8]$/.test(key)) {
      const color = PALETTE_ROWS[0]?.[Number(key) - 1];
      if (color !== undefined) changeSettings({ color: color.hex });
    } else if (!control && !event.altKey && key.length === 1) {
      const next = toolByKey(key);
      if (next === undefined) return;
      chooseTool(next.id);
    } else {
      return;
    }
    event.preventDefault();
  };

  // 편집 화면이 떠 있는 동안 키는 모두 여기서 받는다. 초점이 어디로 가도 뒤의 노트에 글자가 들어가지 않는다.
  const keyHandler = useRef(onKeyDown);
  keyHandler.current = onKeyDown;
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLTextAreaElement) return;
      if (!rootRef.current?.contains(document.activeElement)) rootRef.current?.focus();
      keyHandler.current(event);
      event.stopPropagation();
    };
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  const onWheel = (event: React.WheelEvent<HTMLDivElement>): void => {
    if (levelKindOf(panelTool) === null || event.deltaY === 0) return;
    const level = Math.max(0, Math.min(LEVEL_COUNT - 1, panelSettings.level + (event.deltaY < 0 ? 1 : -1)));
    if (level !== panelSettings.level) changeSettings({ level });
  };

  return (
    <div ref={rootRef} className="image-editor" role="dialog" aria-label="이미지 편집" tabIndex={-1}>
      <div className="image-editor-bar">
        <button type="button" className="image-editor-back" onClick={() => void leave()} disabled={saving}>
          <ArrowLeft size={14} aria-hidden />
          노트로
          <kbd>Esc</kbd>
        </button>
        <div className="image-editor-title">
          <span>이미지 편집</span>
          {caption !== "" && <span className="image-editor-caption">{caption}</span>}
        </div>
        <span className="image-editor-size">
          원본 {scene.base.w} × {scene.base.h}
        </span>
        <button type="button" className="image-editor-icon" aria-label="되돌리기" title="되돌리기 (Ctrl+Z)" disabled={history.past.length === 0} onClick={() => setHistory(undo)}>
          <Undo2 size={15} aria-hidden />
        </button>
        <button type="button" className="image-editor-icon" aria-label="다시 실행" title="다시 실행 (Ctrl+Shift+Z)" disabled={history.future.length === 0} onClick={() => setHistory(redo)}>
          <Redo2 size={15} aria-hidden />
        </button>
      </div>
      <div className="image-editor-body" onWheel={onWheel}>
        <ToolRail tool={tool} onChange={chooseTool} />
        {image === null ? (
          <div className="image-stage" />
        ) : (
          <SceneCanvas
            image={image}
            scene={scene}
            tool={tool}
            settings={settings[tool]}
            selected={selected}
            onSelect={setSelected}
            onCommit={(next, select) => {
              setHistory((current) => commit(current, next));
              setSelected(select);
            }}
          />
        )}
        <ToolPanel tool={panelTool} settings={panelSettings} scene={scene} hasSelection={selectedShape !== undefined} onChange={changeSettings} />
      </div>
    </div>
  );
}
