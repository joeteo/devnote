import { PALETTE_ROWS, type Scene } from "@shared/scene/index.js";
import { LEVEL_COUNT, TOOLS, levelKindOf, levelValue, type BackgroundMode, type FillMode, type ToolId, type ToolSettings } from "./tools.js";

function Palette({ label, value, onPick }: { readonly label: string; readonly value: string; readonly onPick: (hex: string) => void }) {
  return (
    <div className="image-palette" role="radiogroup" aria-label={label}>
      {PALETTE_ROWS.map((row, rowIndex) =>
        row.map((color, index) => (
          <button
            key={color.hex}
            type="button"
            role="radio"
            aria-checked={value === color.hex}
            aria-label={rowIndex === 0 ? `${color.name} (${index + 1})` : color.name}
            title={rowIndex === 0 ? `${color.name} (${index + 1})` : color.name}
            style={{ background: color.hex }}
            onClick={() => onPick(color.hex)}
          />
        )),
      )}
    </div>
  );
}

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

interface ToolPanelProps {
  /** 설정을 보일 도구. 도형을 골랐으면 그 도형의 도구다. */
  readonly tool: ToolId;
  readonly settings: ToolSettings;
  readonly scene: Scene;
  readonly hasSelection: boolean;
  readonly onChange: (patch: Partial<ToolSettings>) => void;
  /** 자르는 중일 때 */
  readonly crop: { readonly onReset: () => void; readonly onApply: () => void; readonly onCancel: () => void } | null;
}

const COLOR_LABEL: Partial<Record<ToolId, string>> = { highlight: "색", text: "글자 색", counter: "채움 색" };

const LEVEL_LABEL = { width: "굵기", textSize: "크기", counterSize: "크기", block: "블록 크기", radius: "흐림 정도" } as const;

/** 오른쪽 도구 설정. 색은 한 팔레트, 굵기는 미리보기와 5단계 막대로 정한다. */
export function ToolPanel({ tool, settings, scene, hasSelection, onChange, crop }: ToolPanelProps) {
  const info = TOOLS.find((candidate) => candidate.id === tool);
  const levelKind = levelKindOf(tool);
  const usesColor = tool !== "mosaic" && tool !== "blur" && tool !== "select" && tool !== "crop";
  const usesFill = tool === "rect" || tool === "ellipse";

  return (
    <aside className="image-tool-panel" aria-label="도구 설정">
      <div className="image-panel-title">
        <h2>{info?.name}</h2>
        {info !== undefined && <kbd>{info.key}</kbd>}
      </div>

      {crop !== null && (
        <section>
          <p className="image-panel-hint">가장자리를 끌어 범위를 정합니다. 원본은 그대로 남아 나중에 다시 넓힐 수 있습니다.</p>
          <div className="image-panel-actions">
            <button type="button" className="primary" onClick={crop.onApply}>
              자르기 <kbd>Enter</kbd>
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

      {tool === "select" && !hasSelection && <p className="image-panel-hint">표시를 눌러 고르면 여기서 색과 굵기를 바꿀 수 있습니다.</p>}

      {usesColor && (
        <section>
          <span className="image-panel-label">{COLOR_LABEL[tool] ?? "선 색"}</span>
          <Palette label={COLOR_LABEL[tool] ?? "선 색"} value={settings.color} onPick={(color) => onChange({ color })} />
        </section>
      )}

      {usesFill && (
        <section>
          <span className="image-panel-label">채우기</span>
          <Segmented<FillMode> label="채우기" value={settings.fill} options={[["none", "없음"], ["translucent", "반투명"]]} onPick={(fill) => onChange({ fill })} />
        </section>
      )}

      {tool === "text" && (
        <section>
          <span className="image-panel-label">배경</span>
          <Segmented<BackgroundMode>
            label="배경"
            value={settings.background}
            options={[["none", "없음"], ["solid", "채움"], ["translucent", "반투명"]]}
            onPick={(background) => onChange({ background })}
          />
          {settings.background !== "none" && (
            <div className="image-panel-subsection">
              <Palette label="배경 색" value={settings.backgroundColor} onPick={(backgroundColor) => onChange({ backgroundColor })} />
            </div>
          )}
        </section>
      )}

      {tool === "counter" && (
        <section>
          <span className="image-panel-label">숫자 색</span>
          <Segmented label="숫자 색" value={settings.numberColor} options={[["#ffffff", "흰색"], ["#212529", "검정"]]} onPick={(numberColor) => onChange({ numberColor })} />
        </section>
      )}

      {levelKind !== null && (
        <section>
          <span className="image-panel-label">{LEVEL_LABEL[levelKind]}</span>
          {levelKind === "width" && (
            <svg className="image-level-preview" viewBox="0 0 200 28" aria-hidden>
              <line x1="16" y1="14" x2="184" y2="14" stroke={settings.color} strokeWidth={Math.min(20, levelValue("width", settings.level, scene) / Math.max(1, scene.base.w / 1600))} strokeLinecap="round" />
            </svg>
          )}
          <input
            type="range"
            aria-label={LEVEL_LABEL[levelKind]}
            min={1}
            max={LEVEL_COUNT}
            step={1}
            value={settings.level + 1}
            onChange={(event) => onChange({ level: Number(event.target.value) - 1 })}
          />
          <p className="image-panel-hint">마우스 휠로도 조절합니다.</p>
        </section>
      )}

      <section className="image-panel-keys">
        <span className="image-panel-label">키보드</span>
        <dl>
          <dt>Shift</dt>
          <dd>45° · 정사각형 · 정원 고정</dd>
          <dt>Del</dt>
          <dd>고른 표시 지우기</dd>
          <dt>Ctrl Z</dt>
          <dd>되돌리기</dd>
          <dt>1–8</dt>
          <dd>윗줄 색 고르기</dd>
          <dt>Esc</dt>
          <dd>노트로 돌아가기</dd>
        </dl>
      </section>
    </aside>
  );
}
