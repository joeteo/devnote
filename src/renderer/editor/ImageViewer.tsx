import { PenLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { compositeUrl } from "./asset-versions.js";
import type { FigureTarget } from "./ImageHoverActions.js";

/**
 * 확대 뷰. 창에 맞춰 보이고, 원본이 더 크면 누를 때마다 원본 크기와 맞춤 크기를 오간다.
 * Esc 나 바깥을 누르면 닫는다.
 */
export function ImageViewer({
  target,
  onClose,
  onEdit,
}: {
  readonly target: FigureTarget;
  readonly onClose: () => void;
  readonly onEdit: (pos: number) => void;
}) {
  const [actualSize, setActualSize] = useState(false);
  const [larger, setLarger] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // 보는 동안 친 키가 뒤의 본문에 들어가지 않게 초점을 가져온다
  useEffect(() => dialogRef.current?.focus(), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  /** 맞춤 크기로 줄어들었는지. 줄어든 경우에만 원본 크기로 볼 수 있다. */
  const measure = (): void => {
    const image = imageRef.current;
    if (image !== null && !actualSize) setLarger(image.naturalWidth > image.clientWidth || image.naturalHeight > image.clientHeight);
  };

  return (
    <div ref={dialogRef} className="image-viewer" role="dialog" aria-label="크게 보기" tabIndex={-1} onClick={onClose}>
      <button
        type="button"
        className="image-viewer-edit"
        onClick={(event) => {
          event.stopPropagation();
          onEdit(target.pos);
        }}
      >
        <PenLine size={15} aria-hidden />
        편집
      </button>
      <button type="button" className="image-viewer-close" aria-label="닫기" title="닫기 (Esc)" onClick={onClose}>
        <X size={18} aria-hidden />
      </button>
      <div className={actualSize ? "image-viewer-stage actual" : "image-viewer-stage"}>
        <img
          ref={imageRef}
          src={compositeUrl(target.imageId)}
          alt={target.caption}
          className={larger ? "zoomable" : undefined}
          onLoad={measure}
          onClick={(event) => {
            event.stopPropagation();
            if (larger) setActualSize((actual) => !actual);
          }}
        />
        {target.caption !== "" && !actualSize && <p className="image-viewer-caption">{target.caption}</p>}
      </div>
    </div>
  );
}
