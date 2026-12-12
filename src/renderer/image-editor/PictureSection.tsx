import { useEffect, useState } from "react";
import { imageEditorText } from "./messages/index.js";

/** 배경 지우기 중 그림을 누르면 할 일 */
export type PictureMarkMode = "erase" | "keep";

export interface PictureSettings {
  /** 자르는 중 */
  readonly cropping: boolean;
  /** 배경 지우는 중이면 그 상태, 아니면 null */
  readonly removal: { readonly tolerance: number; readonly mode: PictureMarkMode } | null;
  readonly onCrop: () => void;
  readonly onFinishCrop: (apply: boolean) => void;
  readonly onStartRemoval: () => void;
  readonly onTolerance: (tolerance: number) => void;
  readonly onMarkMode: (mode: PictureMarkMode) => void;
  readonly onResetRemoval: () => void;
  readonly onFinishRemoval: (apply: boolean) => void;
}

/** [적용 Enter] [취소 Esc] */
function FinishButtons({ onFinish }: { readonly onFinish: (apply: boolean) => void }) {
  const text = imageEditorText();
  return (
    <div className="image-panel-actions">
      <button type="button" className="primary" onClick={() => onFinish(true)}>
        {text.apply} <kbd>Enter</kbd>
      </button>
      <button type="button" onClick={() => onFinish(false)}>
        {text.cancel} <kbd>Esc</kbd>
      </button>
    </div>
  );
}

/** 그림 칸(설계서 5.7): 넣은 그림 하나를 골랐을 때 패널에 보인다. 자르기와 배경 지우기는 들어갔다가 적용·취소로 나오는 모드다 */
export function PictureSection({ picture }: { readonly picture: PictureSettings }) {
  const text = imageEditorText();
  const removal = picture.removal;
  const [tolerance, setTolerance] = useState(removal?.tolerance ?? 0);
  useEffect(() => setTolerance(removal?.tolerance ?? 0), [removal?.tolerance]);
  // 놓을 때 한 번만 다시 지운다(끄는 동안 그림을 여러 장 만들지 않게)
  const commit = (): void => {
    if (removal !== null && tolerance !== removal.tolerance) picture.onTolerance(tolerance);
  };
  if (picture.cropping) {
    return (
      <section>
        <FinishButtons onFinish={picture.onFinishCrop} />
      </section>
    );
  }
  if (removal !== null) {
    return (
      <>
        <section>
          <span className="image-panel-label">{text.backgroundTolerance}</span>
          <input type="range" aria-label={text.backgroundTolerance} min={0} max={100} step={1} value={tolerance} onChange={(event) => setTolerance(Number(event.target.value))} onPointerUp={commit} onKeyUp={commit} />
        </section>
        <section>
          <span className="image-panel-label">{text.markModeLabel}</span>
          <div className="image-segmented" role="radiogroup" aria-label={text.markModeLabel}>
            {(["erase", "keep"] as const).map((mode) => (
              <button key={mode} type="button" role="radio" aria-checked={removal.mode === mode} onClick={() => picture.onMarkMode(mode)}>
                {mode === "erase" ? text.markErase : text.markKeep}
              </button>
            ))}
          </div>
          <p className="image-panel-hint">{text.markHint}</p>
        </section>
        <section>
          <div className="image-panel-actions">
            <button type="button" onClick={picture.onResetRemoval}>
              {text.resetRemoval}
            </button>
          </div>
          <FinishButtons onFinish={picture.onFinishRemoval} />
        </section>
      </>
    );
  }
  return (
    <>
      <section>
        <div className="image-panel-actions">
          <button type="button" onClick={picture.onCrop}>
            {text.cropPicture}
          </button>
          <button type="button" onClick={picture.onStartRemoval}>
            {text.removeBackground}
          </button>
        </div>
      </section>
      <p className="image-panel-hint">{text.pictureHint}</p>
    </>
  );
}
