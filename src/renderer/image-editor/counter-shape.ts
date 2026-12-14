/** 번호(동그라미+숫자) 모양. 엔진 없이 도는 순수 계산이라 편집기·AI 표시 변환이 같이 쓴다 */
import { roleOf } from "./effects.js";

const SANS = 2;

/** 번호 동그라미와 숫자 뼈대. 버전 1 장면을 바꿀 때도 쓴다 */
export function counterSkeletons(cx: number, cy: number, radius: number, value: number, fill: string, textColor: string, group: string, border: string | null = null): Record<string, unknown>[] {
  return [
    { type: "ellipse", x: cx - radius, y: cy - radius, width: radius * 2, height: radius * 2, ...counterCircleStyle(fill, border, radius), fillStyle: "solid", roughness: 0, groupIds: [group], customData: { devnote: "counter" } },
    { type: "text", x: cx, y: cy, text: String(value), fontSize: radius * 1.1, fontFamily: SANS, textAlign: "center", strokeColor: textColor, groupIds: [group], customData: { devnote: "counter" } },
  ];
}

/** 번호의 동그라미+숫자 묶음. 번호를 만들 때 붙인 맨 안쪽 묶음이다(사용자가 묶으면 바깥에 더해진다) */
export function counterGroupOf(element: { readonly groupIds: readonly string[]; readonly customData?: unknown }): string | undefined {
  return roleOf(element) === "counter" ? element.groupIds[0] : undefined;
}

/** 번호 동그라미의 칠과 테두리. 테두리가 없으면 동그라미 색으로 가는 선을 둔다(가장자리를 매끈하게) */
export function counterCircleStyle(fill: string, border: string | null, radius: number): { strokeColor: string; backgroundColor: string; strokeWidth: number } {
  return border === null ? { strokeColor: fill, backgroundColor: fill, strokeWidth: 1 } : { strokeColor: border, backgroundColor: fill, strokeWidth: Math.max(1.5, radius * 0.14) };
}
