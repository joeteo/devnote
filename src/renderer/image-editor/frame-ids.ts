/** 앱이 까는 요소의 ID(원본 이미지·넓힌 바탕·자르기 틀·그림 위 가리기). 엔진 없이 쓰는 순수 판정이라 연결선 계산도 쓴다 */

export const BASE_ID = "devnote-base";
/** 넓힌 캔버스의 바탕. 표시가 사진 밖으로 나가면 편집 화면에 깔고, 저장하지 않는다 */
export const CANVAS_ID = "devnote-canvas";
/** 자르기 범위(장면 좌표). 엔진의 되돌리기 기록에 남도록 보이지 않는 잠근 요소로 둔다 */
export const CROP_ID = "devnote-crop";
/** 가리기를 다시 구울 때 새 바탕이 다 읽힐 때까지 아래에 남겨 두는 옛 바탕 */
export const PREVIOUS_BASE_ID = "devnote-base-previous";
/** 넣은 그림 위에 겹치는 가리기(블러·모자이크를 입힌 부분만 있는 그림). 저장하지 않는다 */
export const EFFECT_OVERLAY_PREFIX = "devnote-effect-";

/** 앱이 까는 요소(원본 이미지·넓힌 바탕·그림 위 가리기). 표시가 아니다 */
export function isFrameElement(element: { readonly id: string }): boolean {
  return element.id === BASE_ID || element.id === CANVAS_ID || element.id === PREVIOUS_BASE_ID || element.id === CROP_ID || isEffectOverlay(element);
}

/** 넣은 그림 위에 앱이 겹친 가리기인가 */
export function isEffectOverlay(element: { readonly id: string }): boolean {
  return element.id.startsWith(EFFECT_OVERLAY_PREFIX);
}
