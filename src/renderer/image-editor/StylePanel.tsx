import { ChevronDown, Keyboard } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ColorField } from "./ColorField.js";
import { ColorPicker } from "./ColorPicker.js";
import type { PanelKind } from "./engine.js";
import { HIGHLIGHT_COLORS, LEVEL_COUNT, levelValue, type ArrowEnds, type EditorStyle, type FillMode, type LineStyle } from "./style.js";
import type { Smoothing } from "./stroke-smoothing.js";
import { toolInfo, type ToolId } from "./tools.js";

function Segmented<T extends string>({ label, value, options, onPick }: { readonly label: string; readonly value: T; readonly options: readonly (readonly [T, string])[]; readonly onPick: (value: T) => void }) {
  return (
    <div className="image-segmented" role="radiogroup" aria-label={label}>
      {options.map(([option, name]) => (
        <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onPick(option)}>
          {name}
        </button>
      ))}
    </div>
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
  readonly tool: ToolId;
  readonly selectedCount: number;
  readonly style: EditorStyle;
  readonly onChange: (patch: Partial<EditorStyle>) => void;
  /** 자르는 중이면 */
  readonly crop: { readonly onApply: () => void; readonly onCancel: () => void; readonly onReset: () => void } | null;
}

const KIND_NAME: Readonly<Record<PanelKind, string>> = {
  shape: "도형",
  line: "선",
  arrow: "화살표",
  pen: "펜",
  highlight: "형광펜",
  text: "텍스트",
  counter: "번호",
  mosaic: "모자이크",
  blur: "블러",
};

/** 오른쪽 설정 패널(설계서 5.3). 고른 개체가 있으면 그 개체, 없으면 지금 도구의 설정을 보인다 */
export function StylePanel({ kind, tool, selectedCount, style, onChange, crop }: StylePanelProps) {
  const info = toolInfo(tool);
  const [showKeys, setShowKeys] = useState(false);
  const title = selectedCount > 0 && kind !== null ? (selectedCount > 1 ? `${KIND_NAME[kind]} 외 ${selectedCount - 1}개` : KIND_NAME[kind]) : info.name;
  const recent = style.recentColors;
  const widthPreview = (
    <svg className="image-level-preview" viewBox="0 0 200 28" aria-hidden>
      <line x1="16" y1="14" x2="184" y2="14" stroke={style.color} strokeWidth={levelValue("width", style.width, 1)} strokeLinecap="round" strokeDasharray={style.lineStyle === "dashed" ? `8 ${8 + levelValue("width", style.width, 1)}` : undefined} />
    </svg>
  );
  const smoothing = (
    <Section label="손떨림 보정">
      <Segmented<"0" | "1" | "2"> label="손떨림 보정" value={String(style.smoothing) as "0" | "1" | "2"} options={[["0", "약"], ["1", "중"], ["2", "강"]]} onPick={(level) => onChange({ smoothing: Number(level) as Smoothing })} />
    </Section>
  );
  const lineStyle = (
    <Section label="선 종류">
      <Segmented<LineStyle> label="선 종류" value={style.lineStyle} options={[["solid", "실선"], ["dashed", "점선"]]} onPick={(lineStyle) => onChange({ lineStyle })} />
    </Section>
  );

  return (
    <aside className="image-tool-panel" aria-label="설정">
      <div className="image-panel-title">
        <h2>{title}</h2>
        {selectedCount === 0 && <kbd>{info.key}</kbd>}
      </div>

      {crop !== null && (
        <section>
          <div className="image-panel-actions">
            <button type="button" className="primary" onClick={crop.onApply}>
              적용 <kbd>Enter</kbd>
            </button>
            <button type="button" onClick={crop.onCancel}>
              취소
            </button>
          </div>
          <button type="button" className="image-panel-link" onClick={crop.onReset}>
            원래 크기로
          </button>
        </section>
      )}

      {(kind === "shape" || kind === "line" || kind === "arrow" || kind === "pen") && (
        <>
          <Section label="선 색">
            <ColorPicker label="선 색" value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          {kind === "shape" && (
            <Section label="채우기">
              <Segmented<FillMode> label="채우기" value={style.fill} options={[["none", "없음"], ["translucent", "반투명"], ["solid", "채움"]]} onPick={(fill) => onChange({ fill })} />
              {style.fill !== "none" && (
                <div className="image-panel-subsection">
                  <ColorField label="채우기 색" value={style.fillColor} recent={recent} onPick={(fillColor) => fillColor !== null && onChange({ fillColor })} />
                </div>
              )}
            </Section>
          )}
          <Level label="굵기" value={style.width} onPick={(width) => onChange({ width })} preview={widthPreview} />
          {kind !== "pen" && lineStyle}
          {kind === "pen" && smoothing}
          {kind === "arrow" && (
            <>
              <Section label="촉">
                <Segmented<ArrowEnds> label="화살표 촉" value={style.arrowEnds} options={[["end", "끝"], ["both", "양쪽"], ["none", "없음"]]} onPick={(arrowEnds) => onChange({ arrowEnds })} />
              </Section>
            </>
          )}
        </>
      )}

      {kind === "highlight" && (
        <>
          <Section label="형광 색">
            <ColorPicker label="형광 색" value={style.highlightColor} recent={recent} colors={HIGHLIGHT_COLORS} onPick={(highlightColor) => highlightColor !== null && onChange({ highlightColor })} />
          </Section>
          <Level label="굵기" value={style.highlightWidth} onPick={(highlightWidth) => onChange({ highlightWidth })} />
          {smoothing}
        </>
      )}

      {kind === "text" && (
        <>
          <Section label="글자 색">
            <ColorPicker label="글자 색" value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          <Level label="크기" value={style.textSize} onPick={(textSize) => onChange({ textSize })} />
          <div className="image-panel-pair">
            <Section label="배경">
              <ColorField label="배경" value={style.textBackground} recent={recent} allowNone onPick={(textBackground) => onChange({ textBackground })} />
            </Section>
            <Section label="테두리">
              <ColorField label="테두리" value={style.textBorder} recent={recent} allowNone onPick={(textBorder) => onChange({ textBorder })} />
            </Section>
          </div>
        </>
      )}

      {kind === "counter" && (
        <>
          <Section label="색">
            <ColorPicker label="번호 색" value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          <Level label="크기" value={style.counterSize} onPick={(counterSize) => onChange({ counterSize })} />
        </>
      )}

      {(kind === "mosaic" || kind === "blur") && <Level label="세기" value={style.effect} onPick={(effect) => onChange({ effect })} />}

      {selectedCount === 0 && <p className="image-panel-hint">{info.hint}</p>}

      {/* 단축키는 접어 둔다. 도구 단축키는 도구 막대의 글자와 설명에 있다 */}
      <section className="image-panel-keys">
        <button type="button" className="image-panel-keys-toggle" aria-expanded={showKeys} onClick={() => setShowKeys((shown) => !shown)}>
          <Keyboard size={13} aria-hidden />
          단축키
          <ChevronDown size={13} aria-hidden className="chevron" />
        </button>
        {showKeys && (
        <dl>
          <dt>Esc</dt>
          <dd>선택 도구로 · 고르기 풀기</dd>
          <dt>Ctrl Enter</dt>
          <dd>완료(노트로)</dd>
          <dt>Del</dt>
          <dd>고른 개체 지우기</dd>
          <dt>Ctrl Z</dt>
          <dd>되돌리기</dd>
          <dt>Ctrl D</dt>
          <dd>복제</dd>
          <dt>Space</dt>
          <dd>끌어서 화면 옮기기</dd>
          <dt>Ctrl 휠</dt>
          <dd>확대 · 축소</dd>
        </dl>
        )}
      </section>
    </aside>
  );
}
