import { newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { roleOf } from "./effects.js";

import { counterGroupOf } from "./counter-shape.js";

export { counterCircleStyle, counterGroupOf, counterSkeletons } from "./counter-shape.js";

type Element = ExcalidrawElement;

/**
 * 번호는 동그라미와 숫자 두 요소를 한 묶음(group)으로 둔다. 엔진의 상자 글은 안쪽 여백 때문에 작은 동그라미를 늘리므로 쓰지 않는다.
 * 둘 다 customData.devnote 가 "counter" 다.
 */
export function counterLabelOf(elements: readonly Element[], counter: Element): ExcalidrawTextElement | undefined {
  const group = counterGroupOf(counter);
  return elements.find((element): element is ExcalidrawTextElement => element.type === "text" && group !== undefined && counterGroupOf(element) === group);
}

/** 본문 글꼴의 숫자가 글자 상자 가운데보다 위에 그려지는 만큼(글자 크기에 대한 비율, 그린 픽셀로 잰 값). 상자 아래쪽은 g·y 처럼 내려가는 글자 자리다 */
const DIGIT_RISE = 0.087;

/** 숫자가 동그라미 가운데에 보이게 둔다 */
export function centered(label: ExcalidrawTextElement, circle: Element): ExcalidrawTextElement {
  return newElementWith(label, { x: circle.x + circle.width / 2 - label.width / 2, y: circle.y + circle.height / 2 - label.height / 2 + label.fontSize * DIGIT_RISE });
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

/** 변환한 번호들의 숫자를 동그라미 가운데로 옮긴다 */
export function centerCounterLabels(elements: readonly Element[]): Element[] {
  return elements.map((element) => {
    if (element.type !== "text" || roleOf(element) !== "counter") return element;
    const group = counterGroupOf(element);
    const circle = elements.find((candidate) => candidate.type === "ellipse" && group !== undefined && counterGroupOf(candidate) === group);
    return circle === undefined ? element : centered(element, circle);
  });
}

