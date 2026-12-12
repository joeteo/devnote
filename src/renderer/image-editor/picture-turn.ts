/** 그림 돌리기·대칭(PPT 의 회전 메뉴) */
export type PictureTurn = "left" | "right" | "vertical" | "horizontal";

/** 돌리거나 뒤집은 그림의 각도·뒤집기. 대칭은 화면 기준이다(돌린 그림도 보이는 대로 좌우·상하가 바뀐다) */
export function turnedPicture(element: { readonly angle: number; readonly scale: readonly [number, number] }, turn: PictureTurn): { angle: number; scale: [number, number] } {
  const full = Math.PI * 2;
  const normal = (angle: number): number => ((angle % full) + full) % full;
  const [sx, sy] = element.scale;
  switch (turn) {
    case "left":
      return { angle: normal(element.angle - Math.PI / 2), scale: [sx, sy] };
    case "right":
      return { angle: normal(element.angle + Math.PI / 2), scale: [sx, sy] };
    case "horizontal":
      return { angle: normal(-element.angle), scale: [-sx, sy] };
    case "vertical":
      return { angle: normal(-element.angle), scale: [sx, -sy] };
  }
}
