import { AlignCenter, AlignLeft, AlignRight, ChevronDown, Keyboard, Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ColorPicker } from "./ColorPicker.js";
import type { PanelKind } from "./engine.js";
import { HIGHLIGHT_COLORS, LEVEL_COUNT, TEXT_SIZE_MAX, TEXT_SIZE_MIN, levelValue, stepTextSize, widthKeyOf, type ArrowEnds, type ArrowHead, type TextAlign, type TextVerticalAlign, type EditorStyle, type FillMode, type LineStyle } from "./style.js";
import { toolInfo, type ToolId } from "./tools.js";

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
  return (
    <div className="image-stepper">
      <button type="button" aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onStep(-1)}>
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
      <button type="button" aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onStep(1)}>
        <Plus size={13} aria-hidden />
      </button>
    </div>
  );
}

/** 세로 맞춤 그림: 가로 막대와 그 막대로 가는 화살표(PowerPoint·구글 문서 처럼) */
function VerticalAlignIcon({ at }: { readonly at: "top" | "middle" | "bottom" }) {
  const bar = at === "top" ? 2.5 : at === "bottom" ? 13.5 : 8;
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="2.5" y1={bar} x2="13.5" y2={bar} />
      {at === "top" && <path d="M8 13V5.5M5.5 8 8 5.5 10.5 8" />}
      {at === "bottom" && <path d="M8 3v7.5M5.5 8 8 10.5 10.5 8" />}
      {at === "middle" && <path d="M8 1.5v4M6 3.8 8 5.8 10 3.8M8 14.5v-4M6 12.2 8 10.2 10 12.2" />}
    </svg>
  );
}

/** 선 모양 그림(28×14). 선 종류·화살표 방향·머리에 쓴다 */
function LineIcon({ dash, dotted = false, start, end }: { readonly dash?: string; readonly dotted?: boolean; readonly start?: "arrow" | "triangle"; readonly end?: "arrow" | "triangle" }) {
  const head = (kind: "arrow" | "triangle", tip: number, back: number) =>
    kind === "arrow" ? <polyline points={`${back},3 ${tip},7 ${back},11`} fill="none" /> : <polygon points={`${back},2.5 ${tip},7 ${back},11.5`} fill="currentColor" stroke="none" />;
  return (
    <svg width="28" height="14" viewBox="0 0 28 14" aria-hidden stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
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
  /** 번호 도구의 다음 번호 */
  readonly counter: { readonly next: number; readonly onNext: (value: number) => void };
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
export function StylePanel({ kind, tool, selectedCount, style, onChange, counter, crop }: StylePanelProps) {
  const info = toolInfo(tool);
  const [showKeys, setShowKeys] = useState(false);
  const title = selectedCount > 0 && kind !== null ? (selectedCount > 1 ? `${KIND_NAME[kind]} 외 ${selectedCount - 1}개` : KIND_NAME[kind]) : info.name;
  const recent = style.recentColors;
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
      <span id="pen-smoothing-label">손떨림 보정</span>
      <button type="button" role="switch" aria-checked={style.smoothPen} aria-labelledby="pen-smoothing-label" title="다 그은 뒤 선을 살짝 다듬습니다" onClick={() => onChange({ smoothPen: !style.smoothPen })}>
        <span aria-hidden />
      </button>
    </div>
  );
  const lineStyle = (
    <Section label="선 종류">
      <Segmented<LineStyle>
        label="선 종류"
        value={style.lineStyle}
        options={[
          ["solid", <LineIcon />, "실선"],
          ["dashed", <LineIcon dash="5 3.5" />, "긴 점선"],
          ["dotted", <LineIcon dotted />, "짧은 점선"],
        ]}
        onPick={(lineStyle) => onChange({ lineStyle })}
      />
    </Section>
  );

  return (
    <aside
      className="image-tool-panel"
      aria-label="설정"
      // 패널 버튼은 포커스를 가져가지 않는다. 글을 쓰다 크기·색을 바꿔도 글쓰기가 이어진다(PowerPoint 처럼)
      onMouseDown={(event) => {
        if (event.target instanceof Element && event.target.closest("button") !== null) event.preventDefault();
      }}
    >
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
              취소 <kbd>Esc</kbd>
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
                  <ColorPicker label="채우기 색" value={style.fillColor} recent={recent} onPick={(fillColor) => fillColor !== null && onChange({ fillColor })} />
                </div>
              )}
            </Section>
          )}
          <Level label="굵기" value={widthLevel} onPick={(level) => onChange({ [widthKey]: level })} preview={widthPreview} />
          {kind !== "pen" && lineStyle}
          {kind === "pen" && smoothing}
          {kind === "arrow" && (
            <>
              <Section label="머리">
                <Segmented<ArrowEnds>
                  label="화살표 머리"
                  value={style.arrowEnds}
                  options={[
                    ["end", <LineIcon end={style.arrowHead} />, "한쪽"],
                    ["both", <LineIcon start={style.arrowHead} end={style.arrowHead} />, "양쪽"],
                  ]}
                  onPick={(arrowEnds) => onChange({ arrowEnds })}
                />
              </Section>
              <Section label="머리 모양">
                <Segmented<ArrowHead>
                  label="화살표 머리 모양"
                  value={style.arrowHead}
                  options={[
                    ["triangle", <LineIcon end="triangle" />, "채운 삼각형"],
                    ["arrow", <LineIcon end="arrow" />, "열린 화살표"],
                  ]}
                  onPick={(arrowHead) => onChange({ arrowHead })}
                />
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
        </>
      )}

      {kind === "text" && (
        <>
          <Section label="글자 색">
            <ColorPicker label="글자 색" value={style.color} recent={recent} onPick={(color) => color !== null && onChange({ color })} />
          </Section>
          <Section label="크기">
            <Stepper label="글자 크기" value={style.textSize} min={TEXT_SIZE_MIN} max={TEXT_SIZE_MAX} onStep={(direction) => onChange({ textSize: stepTextSize(style.textSize, direction) })} onPick={(textSize) => onChange({ textSize })} />
          </Section>
          <Section label="정렬">
            <Segmented<TextAlign>
              label="글 정렬"
              value={style.textAlign}
              options={[
                ["left", <AlignLeft size={15} aria-hidden />, "왼쪽"],
                ["center", <AlignCenter size={15} aria-hidden />, "가운데"],
                ["right", <AlignRight size={15} aria-hidden />, "오른쪽"],
              ]}
              onPick={(textAlign) => onChange({ textAlign })}
            />
          </Section>
          <Section label="맞춤">
            <Segmented<TextVerticalAlign>
              label="글 세로 맞춤"
              value={style.textVerticalAlign}
              options={[
                ["top", <VerticalAlignIcon at="top" />, "위쪽 맞춤"],
                ["middle", <VerticalAlignIcon at="middle" />, "가운데 맞춤"],
                ["bottom", <VerticalAlignIcon at="bottom" />, "아래쪽 맞춤"],
              ]}
              onPick={(textVerticalAlign) => onChange({ textVerticalAlign })}
            />
          </Section>
          <Section label="배경">
            <ColorPicker label="배경" value={style.textBackground} recent={recent} allowNone onPick={(textBackground) => onChange({ textBackground })} />
          </Section>
          <Section label="테두리">
            <ColorPicker label="테두리" value={style.textBorder} recent={recent} allowNone onPick={(textBorder) => onChange({ textBorder })} />
          </Section>
        </>
      )}

      {kind === "counter" && (
        <>
          {selectedCount === 0 && (
            <Section label="다음 번호">
              <Stepper label="다음 번호" value={counter.next} min={1} max={999} onStep={(direction) => counter.onNext(counter.next + direction)} onPick={counter.onNext} />
            </Section>
          )}
          <Section label="숫자 색">
            <ColorPicker label="숫자 색" value={style.counterText} recent={recent} onPick={(counterText) => counterText !== null && onChange({ counterText })} />
          </Section>
          <Section label="배경">
            <ColorPicker label="번호 배경" value={style.counterFill} recent={recent} onPick={(counterFill) => counterFill !== null && onChange({ counterFill })} />
          </Section>
          <Section label="테두리">
            <ColorPicker label="번호 테두리" value={style.counterBorder} recent={recent} allowNone onPick={(counterBorder) => onChange({ counterBorder })} />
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
