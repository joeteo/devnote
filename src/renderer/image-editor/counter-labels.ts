import { newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { roleOf } from "./effects.js";

type Element = ExcalidrawElement;
const SANS = 2;

/**
 * 번호는 동그라미와 숫자 두 요소를 한 묶음(group)으로 둔다. 엔진의 상자 글은 안쪽 여백 때문에 작은 동그라미를 늘리므로 쓰지 않는다.
 * 둘 다 customData.devnote 가 "counter" 다.
 */
export function counterLabelOf(elements: readonly Element[], counter: Element): ExcalidrawTextElement | undefined {
  const group = counter.groupIds.at(-1);
  return elements.find((element): element is ExcalidrawTextElement => element.type === "text" && roleOf(element) === "counter" && group !== undefined && element.groupIds.includes(group));
}

/** 숫자를 동그라미 가운데에 둔다 */
export function centered(label: ExcalidrawTextElement, circle: Element): ExcalidrawTextElement {
  return newElementWith(label, { x: circle.x + circle.width / 2 - label.width / 2, y: circle.y + circle.height / 2 - label.height / 2 });
}

/** 다음 번호 = 그림에 남은 번호 중 가장 큰 것 + 1 (설계서 5.2) */
export function nextCounterNumber(elements: readonly Element[]): number {
  let highest = 0;
  for (const element of elements) {
    if (element.type !== "text" || roleOf(element) !== "counter") continue;
    const value = Number.parseInt(element.text, 10);
    if (Number.isFinite(value)) highest = Math.max(highest, value);
  }
  return highest + 1;
}

/** 번호 동그라미와 숫자 뼈대. 버전 1 장면을 바꿀 때도 쓴다 */
export function counterSkeletons(cx: number, cy: number, radius: number, value: number, fill: string, textColor: string, group: string, border: string | null = null): Record<string, unknown>[] {
  return [
    { type: "ellipse", x: cx - radius, y: cy - radius, width: radius * 2, height: radius * 2, ...counterCircleStyle(fill, border, radius), fillStyle: "solid", roughness: 0, groupIds: [group], customData: { devnote: "counter" } },
    { type: "text", x: cx, y: cy, text: String(value), fontSize: radius * 1.1, fontFamily: SANS, textAlign: "center", strokeColor: textColor, groupIds: [group], customData: { devnote: "counter" } },
  ];
}

/** 번호 동그라미의 칠과 테두리. 테두리가 없으면 동그라미 색으로 가는 선을 둔다(가장자리를 매끈하게) */
export function counterCircleStyle(fill: string, border: string | null, radius: number): { strokeColor: string; backgroundColor: string; strokeWidth: number } {
  return border === null ? { strokeColor: fill, backgroundColor: fill, strokeWidth: 1 } : { strokeColor: border, backgroundColor: fill, strokeWidth: Math.max(1.5, radius * 0.14) };
}

/** 변환한 번호들의 숫자를 동그라미 가운데로 옮긴다 */
export function centerCounterLabels(elements: readonly Element[]): Element[] {
  return elements.map((element) => {
    if (element.type !== "text" || roleOf(element) !== "counter") return element;
    const group = element.groupIds.at(-1);
    const circle = elements.find((candidate) => candidate.type === "ellipse" && roleOf(candidate) === "counter" && group !== undefined && candidate.groupIds.includes(group));
    return circle === undefined ? element : centered(element, circle);
  });
}

