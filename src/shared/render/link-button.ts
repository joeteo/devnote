/** 버튼 모양 링크(a[data-button])의 모양과 색. 빈 값은 처음 모양(연한 파랑)이다 */
export const BUTTON_SHAPES = ["soft", "solid"] as const;
export const BUTTON_COLORS = ["blue", "green", "red", "orange", "purple", "gray"] as const;

export type ButtonShape = (typeof BUTTON_SHAPES)[number];
export type ButtonColor = (typeof BUTTON_COLORS)[number];

export interface ButtonLook {
  readonly shape: ButtonShape;
  readonly color: ButtonColor;
}

const DEFAULT_LOOK: ButtonLook = { shape: "soft", color: "blue" };

/** data-button 에 적는 값 */
export function buttonValueOf({ shape, color }: ButtonLook): string {
  return shape === DEFAULT_LOOK.shape && color === DEFAULT_LOOK.color ? "" : `${shape}-${color}`;
}

export const BUTTON_VALUES: readonly string[] = BUTTON_SHAPES.flatMap((shape) => BUTTON_COLORS.map((color) => buttonValueOf({ shape, color })));

/** data-button 값의 모양과 색. 모르는 값은 처음 모양이다 */
export function buttonLookOf(value: string): ButtonLook {
  for (const shape of BUTTON_SHAPES) for (const color of BUTTON_COLORS) if (buttonValueOf({ shape, color }) === value) return { shape, color };
  return DEFAULT_LOOK;
}
