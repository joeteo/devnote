import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { imageEditorText } from "./messages/index.js";
import type { PictureTurn } from "./picture-turn.js";

export interface PictureSettings {
  /** 자르는 중 */
  readonly cropping: boolean;
  /** 배경 지우는 중이면 그 상태, 아니면 null */
  readonly removal: { readonly tolerance: number } | null;
  readonly onCrop: () => void;
  readonly onFinishCrop: (apply: boolean) => void;
  readonly onStartRemoval: () => void;
  readonly onTolerance: (tolerance: number) => void;
  readonly onResetRemoval: () => void;
  readonly onFinishRemoval: (apply: boolean) => void;
  readonly onTurn: (turn: PictureTurn) => void;
}

/** [적용 Enter] [취소 Esc] (뒤에 덧붙일 단추) */
function FinishButtons({ onFinish, children }: { readonly onFinish: (apply: boolean) => void; readonly children?: ReactNode }) {
  const text = imageEditorText();
  return (
    <div className="image-panel-actions">
      <button type="button" className="primary" onClick={() => onFinish(true)}>
        {text.apply} <kbd>Enter</kbd>
      </button>
      <button type="button" onClick={() => onFinish(false)}>
        {text.cancel} <kbd>Esc</kbd>
      </button>
      {children}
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
          <p className="image-panel-hint">{text.markHint}</p>
        </section>
        <section>
          <FinishButtons onFinish={picture.onFinishRemoval}>
            <button type="button" onClick={picture.onResetRemoval}>
              {text.resetRemoval}
            </button>
          </FinishButtons>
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
        <div className="image-panel-actions image-picture-turns">
          {(
            [
              ["left", text.rotateLeft, RotateCcw],
              ["right", text.rotateRight, RotateCw],
              ["vertical", text.flipVertical, FlipHorizontal2],
              ["horizontal", text.flipHorizontal, FlipVertical2],
            ] as const
          ).map(([turn, label, Icon]) => (
            <button key={turn} type="button" aria-label={label} title={label} onClick={() => picture.onTurn(turn)}>
              <Icon size={15} aria-hidden />
            </button>
          ))}
        </div>
      </section>
      <p className="image-panel-hint">{text.pictureHint}</p>
    </>
  );
}
