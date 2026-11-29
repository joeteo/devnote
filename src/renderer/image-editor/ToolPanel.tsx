import { PALETTE_ROWS, type Scene } from "@shared/scene/index.js";
import { LEVEL_COUNT, TOOLS, levelKindOf, levelValue, type FillMode, type ToolId, type ToolSettings } from "./tools.js";

interface ToolPanelProps {
  /** 설정을 보일 도구. 도형을 골랐으면 그 도형의 도구다. */
  readonly tool: ToolId;
  readonly settings: ToolSettings;
  readonly scene: Scene;
  readonly hasSelection: boolean;
  readonly onChange: (patch: Partial<ToolSettings>) => void;
}

const LEVEL_LABEL = { width: "굵기", textSize: "크기", counterSize: "크기", block: "블록 크기", radius: "흐림 정도" } as const;

/** 오른쪽 도구 설정. 색은 한 팔레트, 굵기는 미리보기와 5단계 막대로 정한다. */
export function ToolPanel({ tool, settings, scene, hasSelection, onChange }: ToolPanelProps) {
  const info = TOOLS.find((candidate) => candidate.id === tool);
  const levelKind = levelKindOf(tool);
  const usesColor = tool !== "mosaic" && tool !== "blur" && tool !== "select";
  const usesFill = tool === "rect" || tool === "ellipse";

  return (
    <aside className="image-tool-panel" aria-label="도구 설정">
      <div className="image-panel-title">
        <h2>{info?.name}</h2>
        {info !== undefined && <kbd>{info.key}</kbd>}
      </div>

      {tool === "select" && !hasSelection && <p className="image-panel-hint">표시를 눌러 고르면 여기서 색과 굵기를 바꿀 수 있습니다.</p>}

      {usesColor && (
        <section>
          <span className="image-panel-label">{tool === "highlight" ? "색" : "선 색"}</span>
          <div className="image-palette" role="radiogroup" aria-label="색">
            {PALETTE_ROWS.map((row, rowIndex) =>
              row.map((color, index) => (
                <button
                  key={color.hex}
                  type="button"
                  role="radio"
                  aria-checked={settings.color === color.hex}
                  aria-label={rowIndex === 0 ? `${color.name} (${index + 1})` : color.name}
                  title={rowIndex === 0 ? `${color.name} (${index + 1})` : color.name}
                  style={{ background: color.hex }}
                  onClick={() => onChange({ color: color.hex })}
                />
              )),
            )}
          </div>
        </section>
      )}

      {usesFill && (
        <section>
          <span className="image-panel-label">채우기</span>
          <div className="image-segmented" role="radiogroup" aria-label="채우기">
            {(["none", "translucent"] as const satisfies readonly FillMode[]).map((mode) => (
              <button key={mode} type="button" role="radio" aria-checked={settings.fill === mode} onClick={() => onChange({ fill: mode })}>
                {mode === "none" ? "없음" : "반투명"}
              </button>
            ))}
          </div>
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
