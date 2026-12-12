import { useEffect, useState } from "react";
import { imageEditorText } from "./messages/index.js";

export interface PictureSettings {
  /** 자르는 중 */
  readonly cropping: boolean;
  /** 배경을 지웠으면 그 허용 범위(0~100), 아니면 null */
  readonly tolerance: number | null;
  readonly onCrop: () => void;
  readonly onFinishCrop: (apply: boolean) => void;
  readonly onRemoveBackground: (tolerance: number) => void;
  readonly onRestore: () => void;
  /** 그림을 눌러 남은 바탕을 지우는 중 */
  readonly erasing: boolean;
  readonly onToggleErase: () => void;
}

/** 그림 칸(설계서 5.7): 넣은 그림 하나를 골랐을 때 패널에 보인다. 자르기와 배경 지우기 */
export function PictureSection({ picture, defaultTolerance }: { readonly picture: PictureSettings; readonly defaultTolerance: number }) {
  const text = imageEditorText();
  const [tolerance, setTolerance] = useState(picture.tolerance ?? defaultTolerance);
  useEffect(() => setTolerance(picture.tolerance ?? defaultTolerance), [picture.tolerance, defaultTolerance]);
  // 놓을 때 한 번만 다시 지운다(끄는 동안 그림을 여러 장 만들지 않게)
  const commit = (): void => {
    if (tolerance !== picture.tolerance) picture.onRemoveBackground(tolerance);
  };
  if (picture.cropping) {
    return (
      <section>
        <div className="image-panel-actions">
          <button type="button" className="primary" onClick={() => picture.onFinishCrop(true)}>
            {text.apply} <kbd>Enter</kbd>
          </button>
          <button type="button" onClick={() => picture.onFinishCrop(false)}>
            {text.cancel} <kbd>Esc</kbd>
          </button>
        </div>
      </section>
    );
  }
  return (
    <>
      <section>
        <div className="image-panel-actions">
          <button type="button" onClick={picture.onCrop}>
            {text.cropPicture}
          </button>
          {picture.tolerance === null && (
            <button type="button" onClick={() => picture.onRemoveBackground(tolerance)}>
              {text.removeBackground}
            </button>
          )}
        </div>
      </section>
      {picture.tolerance !== null && (
        <section>
          <span className="image-panel-label">{text.backgroundTolerance}</span>
          <input
            type="range"
            aria-label={text.backgroundTolerance}
            min={0}
            max={100}
            step={1}
            value={tolerance}
            onChange={(event) => setTolerance(Number(event.target.value))}
            onPointerUp={commit}
            onKeyUp={commit}
          />
          <div className="image-panel-actions">
            <button type="button" aria-pressed={picture.erasing} className={picture.erasing ? "primary" : undefined} onClick={picture.onToggleErase}>
              {text.eraseByClick}
            </button>
          </div>
          {picture.erasing && <p className="image-panel-hint">{text.eraseByClickHint}</p>}
          <button type="button" className="image-panel-link" onClick={picture.onRestore}>
            {text.restoreBackground}
          </button>
        </section>
      )}
    </>
  );
}
