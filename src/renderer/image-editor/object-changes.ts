import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { counterGroupOf } from "./counter-shape.js";

/** 두 장면에서 달라진 개체 찾기(설계서 7.1절). 엔진 없이 도는 순수 계산이다 */

/** 눈에 보이는 값. 앞뒤 순서·묶음·연결 정보만 다르면 바뀐 것으로 보지 않는다 */
const VISIBLE = [
  "type", "x", "y", "width", "height", "angle", "points", "scale", "crop", "fileId",
  "strokeColor", "backgroundColor", "fillStyle", "strokeWidth", "strokeStyle", "opacity", "roundness", "startArrowhead", "endArrowhead",
  "text", "fontSize", "fontFamily", "textAlign", "verticalAlign",
] as const;

/** 개체 하나를 이루는 요소들 */
export type ChangedObject = readonly ExcalidrawElement[];

export interface ObjectChanges {
  /** 옛 장면에서 지웠거나 고치기 전 모습 */
  readonly older: readonly ChangedObject[];
  /** 새 장면에서 더했거나 고친 뒤 모습 */
  readonly newer: readonly ChangedObject[];
}

/** 같은 모양이면 같은 글자. 다시 저장하며 생기는 소수점 차이는 버린다 */
function appearanceOf(element: ExcalidrawElement): string {
  const values = element as unknown as Readonly<Record<string, unknown>>;
  const data = element.customData as { readonly devnote?: unknown; readonly strength?: unknown; readonly headRatio?: unknown } | undefined;
  return JSON.stringify([...VISIBLE.map((name) => values[name] ?? null), data?.devnote ?? null, data?.strength ?? null, data?.headRatio ?? null], (_key, value: unknown) =>
    typeof value === "number" ? Math.round(value * 100) / 100 : value,
  );
}

/** 바뀐 요소를 개체로 모은다: 번호는 동그라미와 숫자가 하나, 도형 안 글은 도형도 바뀌었으면 도형에 든다 */
function objectsOf(changed: readonly ExcalidrawElement[], all: readonly ExcalidrawElement[]): ChangedObject[] {
  const ids = new Set(changed.map((element) => element.id));
  const counters = new Set<string>();
  return changed.flatMap((element): ChangedObject[] => {
    const counter = counterGroupOf(element);
    if (counter !== undefined) {
      if (counters.has(counter)) return [];
      counters.add(counter);
      return [all.filter((member) => counterGroupOf(member) === counter)];
    }
    const container = element.type === "text" ? element.containerId : null;
    return container !== null && ids.has(container) ? [] : [[element]];
  });
}

/** ID 로 짝지어 비교한다. ID 가 달라도 똑같은 모양이 있으면 같은 개체로 본다(버전 1 장면, 다시 만든 표시) */
export function changedObjects(older: readonly ExcalidrawElement[], newer: readonly ExcalidrawElement[]): ObjectChanges {
  const before = new Map(older.map((element) => [element.id, appearanceOf(element)]));
  const kept = new Set(newer.filter((element) => before.get(element.id) === appearanceOf(element)).map((element) => element.id));
  const moved = new Map<string, string[]>();
  for (const element of older) {
    if (kept.has(element.id)) continue;
    const look = appearanceOf(element);
    moved.set(look, [...(moved.get(look) ?? []), element.id]);
  }
  const matched = new Set<string>();
  const added = newer.filter((element) => {
    if (kept.has(element.id)) return false;
    const twin = moved.get(appearanceOf(element))?.shift();
    if (twin !== undefined) matched.add(twin);
    return twin === undefined;
  });
  const removed = older.filter((element) => !kept.has(element.id) && !matched.has(element.id));
  return { older: objectsOf(removed, older), newer: objectsOf(added, newer) };
}
