import { ObjectList, type ObjectListProps } from "./ObjectList.js";
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, Keyboard, Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { VerticalAlignIcon } from "../ui/VerticalAlignIcon.js";
import { CanvasSection, type CanvasSettings } from "./CanvasSection.js";
import { PictureSection, type PictureSettings } from "./PictureSection.js";
import { ColorPicker } from "./ColorPicker.js";
import type { PanelKind } from "./engine.js";
import type { HeadSize } from "@shared/scene/marks.js";
import { HIGHLIGHT_COLORS, LEVEL_COUNT, TEXT_SIZE_MAX, TEXT_SIZE_MIN, levelValue, stepTextSize, widthKeyOf, type ArrowEnds, type ArrowHead, type TextAlign, type TextVerticalAlign, type EditorStyle, type ConnectorKind, type FillMode, type LineStyle } from "./style.js";
import { imageEditorText } from "./messages/index.js";
import { toolInfo, type ToolId } from "./tools.js";
import { MOD_KEY_LABEL, shortcutHint } from "../ui/shortcut-label.js";

/** 한 줄 선택. 이름 대신 그림을 쓰면 셋째 값이 설명(마우스를 올리면 보이는 이름)이다 */
function Segmented<T extends string>({ label, value, options, onPick }: { readonly label: string; readonly value: T; readonly options: readonly (readonly [T, ReactNode, string?])[]; readonly onPick: (value: T) => void }) {
  return (
    <div className="image-segmented" role="radiogroup" aria-label={label}>
      {options.map(([option, content, title]) => (
        <button key={option} type="button" role="radio" aria-checked={value === option} aria-label={title} title={title} className={title === undefined ? undefined : "icon"} onClick={() => onPick(option)}>
          {content}
        </button>
      ))}
    </div>
  );
}

/** − [숫자] + . 숫자는 직접 넣어도 된다 */
function Stepper({ label, value, min, max, onStep, onPick }: { readonly label: string; readonly value: number; readonly min: number; readonly max: number; readonly onStep: (direction: -1 | 1) => void; readonly onPick: (value: number) => void }) {
  const text = imageEditorText();
  return (
    <div className="image-stepper">
      <button type="button" aria-label={text.decrease(label)} disabled={value <= min} onClick={() => onStep(-1)}>
        <Minus size={13} aria-hidden />
      </button>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next) && next >= min && next <= max) onPick(Math.round(next));
        }}
      />
      <button type="button" aria-label={text.increase(label)} disabled={value >= max} onClick={() => onStep(1)}>
        <Plus size={13} aria-hidden />
      </button>
    </div>
  );
}

/** 연결선 종류 그림(24×12) */
function KindIcon({ kind }: { readonly kind: ConnectorKind }) {
  // 곡선은 가운데를 가파르게 해 작게 보여도 휜 것이 드러나게 한다
  const path = kind === "straight" ? "M3 11 L25 3" : kind === "elbow" ? "M3 11 H14 V3 H25" : "M3 11 C17 11 11 3 25 3";
  return (
    <svg width="24" height="12" viewBox="0 0 28 14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

/** 모서리 그림(14×14) */
function CornerIcon({ rounded }: { readonly rounded: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="1.5" y="2.5" width="11" height="9" rx={rounded ? 3 : 0} />
    </svg>
  );
}

/** 화살표 머리 크기 그림(24×12) */
const HEAD_ICON_HALF: Readonly<Record<HeadSize, number>> = { small: 2.6, medium: 4.3, large: 6.6 };

function HeadSizeIcon({ size }: { readonly size: HeadSize }) {
  const half = HEAD_ICON_HALF[size];
  const back = 26 - half * 1.5;
  return (
    <svg width="24" height="12" viewBox="0 0 28 14" aria-hidden stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <line x1="2" y1="7" x2={back} y2="7" />
      <polygon points={`${back},${7 - half} 26,7 ${back},${7 + half}`} fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 선 모양 그림(24×12). 선 종류·화살표 방향·머리에 쓴다 */
function LineIcon({ dash, dotted = false, start, end }: { readonly dash?: string; readonly dotted?: boolean; readonly start?: ArrowHead; readonly end?: ArrowHead }) {
  const head = (kind: ArrowHead, tip: number, back: number) =>
    kind === "arrow" ? (
      <polyline points={`${back},3 ${tip},7 ${back},11`} fill="none" />
    ) : kind === "circle" ? (
      <circle cx={(tip + back) / 2 + (tip > back ? 0.5 : -0.5)} cy="7" r="3" fill="currentColor" stroke="none" />
    ) : (
      <polygon points={`${back},2.5 ${tip},7 ${back},11.5`} fill="currentColor" stroke="none" />
    );
  return (
    <svg width="24" height="12" viewBox="0 0 28 14" aria-hidden stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <line x1={start === undefined ? 2 : 4} y1="7" x2={end === undefined ? 26 : 24} y2="7" strokeDasharray={dotted ? "0.1 4.4" : dash} strokeWidth={dotted ? 2.6 : undefined} />
      {start !== undefined && head(start, 2, 8)}
      {end !== undefined && head(end, 26, 20)}
    </svg>
  );
}

function Level({ label, value, onPick, preview }: { readonly label: string; readonly value: number; readonly onPick: (level: number) => void; readonly preview?: ReactNode }) {
  return (
    <section>
      <span className="image-panel-label">{label}</span>
      {preview}
      <input type="range" aria-label={label} min={1} max={LEVEL_COUNT} step={1} value={value + 1} onChange={(event) => onPick(Number(event.target.value) - 1)} />
    </section>
  );
}

/** 선 색·굵기·선 종류를 함께 쓰는 종류 */
const STROKE_KINDS = ["shape", "line", "arrow", "pen"] as const;

function isStrokeKind(kind: PanelKind): kind is (typeof STROKE_KINDS)[number] {
  return (STROKE_KINDS as readonly PanelKind[]).includes(kind);
}

function Section({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <section>
      <span className="image-panel-label">{label}</span>
      {children}
    </section>
  );
}

interface StylePanelProps {
  /** 패널이 다룰 것: 고른 개체의 종류, 없으면 지금 도구 */
  readonly kind: PanelKind | null;
  /** 고른 개체들의 종류. 둘 이상이면 모두에게 있는 설정만 보인다 */
  readonly selectedKinds: readonly PanelKind[];
  readonly tool: ToolId;
  readonly selectedCount: number;
  readonly style: EditorStyle;
  readonly onChange: (patch: Partial<EditorStyle>) => void;
  /** 번호 도구의 다음 번호 */
  readonly counter: { readonly next: number; readonly onNext: (value: number) => void };
  /** 고른 도형·연결선 안에 글자가 있는가, 모서리를 고를 수 있는가 */
  readonly traits: { readonly labeled: boolean; readonly roundable: boolean };
  /** 자르는 중이면 */
  readonly crop: { readonly onApply: () => void; readonly onCancel: () => void; readonly onReset: () => void } | null;
  /** 캔버스 그림이면 크기·배경. 선택 도구로 아무것도 고르지 않았을 때 보인다 */
  readonly canvas: CanvasSettings | null;
  /** 넣은 그림 하나를 골랐을 때 그 그림 */
  readonly picture: PictureSettings | null;
  readonly objects: ObjectListProps | null;
}

/** 오른쪽 설정 패널(설계서 5.3). 고른 개체가 있으면 그 개체, 없으면 지금 도구의 설정을 보인다 */
export function StylePanel({ kind, selectedKinds, tool, selectedCount, style, onChange, counter, crop, traits, canvas, picture, objects }: StylePanelProps) {
  const text = imageEditorText();
  const info = toolInfo(tool);
  const [showKeys, setShowKeys] = useState(false);
  const showCanvas = canvas !== null && selectedCount === 0 && tool === "select" && crop === null;
  // 배경 지우기 중에는 그 모드 이름이 제목이다
  const title = kind === "picture" && selectedCount === 1 && picture?.removal != null ? text.removeBackground : selectedCount > 0 && kind !== null ? (selectedCount > 1 ? text.selectionTitle(text.panelKindName(kind), selectedCount - 1) : text.panelKindName(kind)) : showCanvas ? text.canvas : text.toolName(info.id);
  // 종류가 섞인 선택은 공통 설정만 보인다. 도형·선·화살표·펜끼리는 선 색·굵기·선 종류가 공통이다
  const mixed = selectedKinds.length > 1;
  const shown = mixed ? null : kind;
  const strokeMix = mixed && selectedKinds.every(isStrokeKind);
  const recent = style.recentColors;
  const highlightColors = HIGHLIGHT_COLORS.map((color) => ({ name: text.highlightColorName(color.id), hex: color.hex }));
  // 굵기는 도구마다 따로 기억한다
  const widthKey = widthKeyOf(kind === "arrow" || kind === "line" || kind === "pen" ? kind : "shape");
  const widthLevel = style[widthKey];
  const widthPreview = (
    <svg className="image-level-preview" viewBox="0 0 200 28" aria-hidden>
      <line x1="16" y1="14" x2="184" y2="14" stroke={style.color} strokeWidth={levelValue("width", widthLevel, 1)} strokeLinecap="round" strokeDasharray={kind === "pen" ? undefined : style.lineStyle === "dashed" ? `8 ${8 + levelValue("width", widthLevel, 1)}` : style.lineStyle === "dotted" ? `1.5 ${6 + levelValue("width", widthLevel, 1)}` : undefined} />
    </svg>
  );
  const smoothing = (
    <div className="image-panel-switch">
      <span id="pen-smoothing-label">{text.smoothPen}</span>
      <button type="button" role="switch" aria-checked={style.smoothPen} aria-labelledby="pen-smoothing-label" title={text.smoothPenTitle} onClick={() => onChange({ smoothPen: !style.smoothPen })}>
        <span aria-hidden />
      </button>
    </div>
  );
  const corners = (
    <Section label={text.corners}>
      <Segmented<"sharp" | "round">
        label={text.corners}
        value={style.rounded ? "round" : "sharp"}
        options={[
          ["sharp", <CornerIcon rounded={false} />, text.cornerSharp],
          ["round", <CornerIcon rounded />, text.cornerRound],
        ]}
        onPick={(corner) => onChange({ rounded: corner === "round" })}
      />
    </Section>
  );
  const kindKey = kind === "line" ? "lineKind" : "arrowKind";
  const connectorKind = (
    <Section label={text.connectorKind}>
      <Segmented<ConnectorKind>
        label={text.connectorKind}
        value={style[kindKey]}
        options={[
          ["straight", <KindIcon kind="straight" />, text.kindStraight],
          ["elbow", <KindIcon kind="elbow" />, text.kindElbow],
          ["curved", <KindIcon kind="curved" />, text.kindCurved],
        ]}
        onPick={(picked) => onChange({ [kindKey]: picked })}
      />
    </Section>
  );
  // 도형·연결선 안 글자. 새로 그릴 때나 글자가 있는 것을 골랐을 때 보인다
  const labelText = (
    <>
      {traits.labeled && (
        <Section label={text.textColor}>
          <ColorPicker label={text.textColor} value={style.labelColor} recent={recent} onPick={(labelColor) => labelColor !== null && onChange({ labelColor })} />
        </Section>
      )}
      <Section label={text.size}>
        <Stepper label={text.fontSize} value={style.textSize} min={TEXT_SIZE_MIN} max={TEXT_SIZE_MAX} onStep={(direction) => onChange({ textSize: stepTextSize(style.textSize, direction) })} onPick={(textSize) => onChange({ textSize })} />
      </Section>
      {kind === "shape" && traits.labeled && (
        <Section label={text.alignment}>
          <Segmented<TextAlign>
            label={text.textAlignment}
            value={style.textAlign}
            options={[
              ["left", <AlignLeft size={15} aria-hidden />, text.alignLeft],
              ["center", <AlignCenter size={15} aria-hidden />, text.alignCenter],
              ["right", <AlignRight size={15} aria-hidden />, text.alignRight],
            ]}
            onPick={(textAlign) => onChange({ textAlign })}
          />
          <div className="image-panel-subsection">
            <Segmented<TextVerticalAlign>
              label={text.textVerticalAlignment}
              value={style.textVerticalAlign}
              options={[
                ["top", <VerticalAlignIcon at="top" />, text.alignTop],
                ["middle", <VerticalAlignIcon at="middle" />, text.alignMiddle],
                ["bottom", <VerticalAlignIcon at="bottom" />, text.alignBottom],
              ]}
              onPick={(textVerticalAlign) => onChange({ textVerticalAlign })}
            />
          </div>
        </Section>
      )}
    </>
  );
  const lineStyle = (
    <Section label={text.lineStyle}>
      <Segmented<LineStyle>
        label={text.lineStyle}
        value={style.lineStyle}
        options={[
          ["solid", <LineIcon />, text.lineSolid],
          ["dashed", <LineIcon dash="5 3.5" />, text.lineDashed],
          ["dotted", <LineIcon dotted />, text.lineDotted],
        ]}
        onPick={(lineStyle) => onChange({ lineStyle })}
      />
    </Section>
  );

  return (
    <aside
      className="image-tool-panel"
      aria-label={text.panel}
      // 패널 버튼은 포커스를 가져가지 않는다. 글을 쓰다 크기·색을 바꿔도 글쓰기가 이어진다(PowerPoint 처럼)
      onMouseDown={(event) => {
        if (event.target instanceof Element && event.target.closest("button") !== null) event.preventDefault();
      }}
    >
      <div className="image-panel-title">
        <h2>{title}</h2>
        {selectedCount === 0 && !showCanvas && <kbd>{info.key}</kbd>}
      </div>

      {crop !== null && (
        <section>
          <div className="image-panel-actions">
            <button type="button" className="primary" onClick={crop.onApply}>
              {text.apply} <kbd>Enter</kbd>
            </button>
            <button type="button" onClick={crop.onCancel}>
              {text.cancel} <kbd>Esc</kbd>
            </button>
          </div>
          <button type="button" className="image-panel-link" onClick={crop.onReset}>
            {text.resetCrop}
          </button>
        </section>
      )}

      {strokeMix && (
        <>
          <Section label={text.strokeColor}>
            <ColorPicker label={text.strokeColor} value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          <Level label={text.thickness} value={widthLevel} onPick={(level) => onChange(Object.fromEntries(selectedKinds.filter(isStrokeKind).map((one) => [widthKeyOf(one), level])) as Partial<EditorStyle>)} preview={widthPreview} />
          {!selectedKinds.includes("pen") && lineStyle}
        </>
      )}

      {(shown === "shape" || shown === "line" || shown === "arrow" || shown === "pen") && (
        <>
          <Section label={text.strokeColor}>
            <ColorPicker label={text.strokeColor} value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          {kind === "shape" && (
            <Section label={text.fill}>
              <Segmented<FillMode> label={text.fill} value={style.fill} options={[["none", text.none], ["translucent", text.fillTranslucent], ["solid", text.fillSolid]]} onPick={(fill) => onChange({ fill })} />
              {style.fill !== "none" && (
                <div className="image-panel-subsection">
                  <ColorPicker label={text.fillColor} value={style.fillColor} recent={recent} onPick={(fillColor) => fillColor !== null && onChange({ fillColor })} />
                </div>
              )}
            </Section>
          )}
          {kind === "shape" && traits.roundable && corners}
          {(kind === "line" || kind === "arrow") && connectorKind}
          <Level label={text.thickness} value={widthLevel} onPick={(level) => onChange({ [widthKey]: level })} preview={widthPreview} />
          {kind !== "pen" && lineStyle}
          {kind === "pen" && smoothing}
          {kind === "arrow" && (
            <>
              <Section label={text.arrowheads}>
                <Segmented<ArrowEnds>
                  label={text.arrowheadsLabel}
                  value={style.arrowEnds}
                  options={[
                    ["end", <LineIcon end={style.arrowHead} />, text.arrowOneEnd],
                    ["both", <LineIcon start={style.arrowHead} end={style.arrowHead} />, text.arrowBothEnds],
                  ]}
                  onPick={(arrowEnds) => onChange({ arrowEnds })}
                />
              </Section>
              <Section label={text.arrowheadStyle}>
                <Segmented<ArrowHead>
                  label={text.arrowheadStyleLabel}
                  value={style.arrowHead}
                  options={[
                    ["triangle", <LineIcon end="triangle" />, text.arrowheadTriangle],
                    ["arrow", <LineIcon end="arrow" />, text.arrowheadOpen],
                    ["circle", <LineIcon end="circle" />, text.arrowheadCircle],
                  ]}
                  onPick={(arrowHead) => onChange({ arrowHead })}
                />
              </Section>
              <Section label={text.arrowheadSize}>
                <Segmented<HeadSize>
                  label={text.arrowheadSizeLabel}
                  value={style.arrowHeadSize}
                  options={[
                    ["small", <HeadSizeIcon size="small" />, text.arrowheadSmall],
                    ["medium", <HeadSizeIcon size="medium" />, text.arrowheadMedium],
                    ["large", <HeadSizeIcon size="large" />, text.arrowheadLarge],
                  ]}
                  onPick={(arrowHeadSize) => onChange({ arrowHeadSize })}
                />
              </Section>
            </>
          )}
          {(kind === "shape" || kind === "line" || kind === "arrow") && (selectedCount === 0 || traits.labeled) && labelText}
        </>
      )}

      {shown === "highlight" && (
        <>
          <Section label={text.highlightColor}>
            <ColorPicker label={text.highlightColor} value={style.highlightColor} recent={recent} colors={highlightColors} onPick={(highlightColor) => highlightColor !== null && onChange({ highlightColor })} />
          </Section>
          <Level label={text.thickness} value={style.highlightWidth} onPick={(highlightWidth) => onChange({ highlightWidth })} />
        </>
      )}

      {shown === "text" && (
        <>
          <Section label={text.textColor}>
            <ColorPicker label={text.textColor} value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          <Section label={text.size}>
            <Stepper label={text.fontSize} value={style.textSize} min={TEXT_SIZE_MIN} max={TEXT_SIZE_MAX} onStep={(direction) => onChange({ textSize: stepTextSize(style.textSize, direction) })} onPick={(textSize) => onChange({ textSize })} />
          </Section>
          <Section label={text.alignment}>
            <Segmented<TextAlign>
              label={text.textAlignment}
              value={style.textAlign}
              options={[
                ["left", <AlignLeft size={15} aria-hidden />, text.alignLeft],
                ["center", <AlignCenter size={15} aria-hidden />, text.alignCenter],
                ["right", <AlignRight size={15} aria-hidden />, text.alignRight],
              ]}
              onPick={(textAlign) => onChange({ textAlign })}
            />
          </Section>
          <Section label={text.verticalAlignment}>
            <Segmented<TextVerticalAlign>
              label={text.textVerticalAlignment}
              value={style.textVerticalAlign}
              options={[
                ["top", <VerticalAlignIcon at="top" />, text.alignTop],
                ["middle", <VerticalAlignIcon at="middle" />, text.alignMiddle],
                ["bottom", <VerticalAlignIcon at="bottom" />, text.alignBottom],
              ]}
              onPick={(textVerticalAlign) => onChange({ textVerticalAlign })}
            />
          </Section>
          <Section label={text.background}>
            <ColorPicker label={text.background} value={style.textBackground} recent={recent} allowNone onPick={(textBackground) => onChange({ textBackground })} />
          </Section>
          <Section label={text.border}>
            <ColorPicker label={text.border} value={style.textBorder} recent={recent} allowNone onPick={(textBorder) => onChange({ textBorder })} />
          </Section>
          {(style.textBackground !== null || style.textBorder !== null) && corners}
        </>
      )}

      {shown === "counter" && (
        <>
          {(selectedCount === 0 || tool === "counter") && (
            <Section label={text.nextNumber}>
              <Stepper label={text.nextNumber} value={counter.next} min={1} max={999} onStep={(direction) => counter.onNext(counter.next + direction)} onPick={counter.onNext} />
            </Section>
          )}
          <Section label={text.numberColor}>
            <ColorPicker label={text.numberColor} value={style.counterText} recent={recent} onPick={(counterText) => counterText !== null && onChange({ counterText })} />
          </Section>
          <Section label={text.background}>
            <ColorPicker label={text.numberBackground} value={style.counterFill} recent={recent} onPick={(counterFill) => counterFill !== null && onChange({ counterFill })} />
          </Section>
          <Section label={text.border}>
            <ColorPicker label={text.numberBorder} value={style.counterBorder} recent={recent} allowNone onPick={(counterBorder) => onChange({ counterBorder })} />
          </Section>
          <Level label={text.size} value={style.counterSize} onPick={(counterSize) => onChange({ counterSize })} />
        </>
      )}

      {(shown === "mosaic" || shown === "blur") && <Level label={text.intensity} value={style.effect} onPick={(effect) => onChange({ effect })} />}
      {shown === "picture" && selectedCount === 1 && picture !== null && <PictureSection picture={picture} />}

      {showCanvas && canvas !== null && <CanvasSection canvas={canvas} recent={recent} />}

      {selectedCount === 0 && !showCanvas && <p className="image-panel-hint">{text.toolHint(info.id)}</p>}

      {objects !== null && <ObjectList {...objects} />}

      {/* 단축키는 접어 둔다. 도구 단축키는 도구 막대의 글자와 설명에 있다 */}
      <section className="image-panel-keys">
        <button type="button" className="image-panel-keys-toggle" aria-expanded={showKeys} onClick={() => setShowKeys((shown) => !shown)}>
          <Keyboard size={13} aria-hidden />
          {text.keyboardShortcuts}
          <ChevronDown size={13} aria-hidden className="chevron" />
        </button>
        {showKeys && (
        <dl>
          <dt>Esc</dt>
          <dd>{text.shortcutEscape}</dd>
          <dt>{shortcutHint("Ctrl+Enter")}</dt>
          <dd>{text.shortcutDone}</dd>
          <dt>Del</dt>
          <dd>{text.shortcutDelete}</dd>
          <dt>{shortcutHint("Ctrl+Z")}</dt>
          <dd>{text.undo}</dd>
          <dt>{shortcutHint("Ctrl+D")}</dt>
          <dd>{text.shortcutDuplicate}</dd>
          <dt>{shortcutHint("Ctrl+G")} · {shortcutHint("Ctrl+Shift+G")}</dt>
          <dd>{text.shortcutGroup}</dd>
          <dt>{shortcutHint("Ctrl+]")} · {shortcutHint("Ctrl+[")}</dt>
          <dd>{text.shortcutOrder}</dd>
          <dt>Space</dt>
          <dd>{text.shortcutPan}</dd>
          <dt>{text.zoomWheelKey(MOD_KEY_LABEL)}</dt>
          <dd>{text.shortcutZoom}</dd>
        </dl>
        )}
      </section>
    </aside>
  );
}
