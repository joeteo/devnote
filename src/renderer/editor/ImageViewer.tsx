import { useRef, useState } from "react";
import { compositeUrl } from "./asset-versions.js";
import type { FigureTarget } from "./ImageHoverActions.js";
import { ViewerOverlay } from "./ViewerOverlay.js";

/** 확대 뷰. 창에 맞춰 보이고, 원본이 더 크면 누를 때마다 원본 크기와 맞춤 크기를 오간다. */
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

  /** 맞춤 크기로 줄어들었는지. 줄어든 경우에만 원본 크기로 볼 수 있다. */
  const measure = (): void => {
    const image = imageRef.current;
    if (image !== null && !actualSize) setLarger(image.naturalWidth > image.clientWidth || image.naturalHeight > image.clientHeight);
  };

  return (
    <ViewerOverlay onClose={onClose} onEdit={() => onEdit(target.pos)}>
      <div className={actualSize ? "viewer-stage actual" : "viewer-stage"}>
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
        {target.caption !== "" && !actualSize && <p className="viewer-caption">{target.caption}</p>}
      </div>
    </ViewerOverlay>
  );
}
