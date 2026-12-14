import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";

/** 앞뒤 순서 바꾸기(PPT 의 맨 앞으로·앞으로·뒤로·맨 뒤로) */
export type OrderMove = "front" | "forward" | "backward" | "back";

/**
 * 고른 개체의 그리는 순서를 바꾼 장면을 돌려준다. 바탕(isFloor: 원본·캔버스·자르기 틀)은 늘 맨 아래에 둔다.
 * 묶음·번호·도형과 그 안 글은 한 덩이로 옮긴다. 앞으로·뒤로는 고르지 않은 덩이 하나를 건너뛴다
 */
export function reorder(elements: readonly ExcalidrawElement[], selected: ReadonlySet<string>, move: OrderMove, isFloor: (element: ExcalidrawElement) => boolean): ExcalidrawElement[] {
  const floor = elements.filter(isFloor);
  const units = unitsOf(elements.filter((element) => !isFloor(element)));
  const picked = (unit: Unit): boolean => unit.some((element) => selected.has(element.id) && !element.isDeleted);
  let ordered: Unit[];
  if (move === "front") ordered = [...units.filter((unit) => !picked(unit)), ...units.filter(picked)];
  else if (move === "back") ordered = [...units.filter(picked), ...units.filter((unit) => !picked(unit))];
  else {
    ordered = [...units];
    const step = move === "forward" ? 1 : -1;
    // 움직이는 쪽 끝의 덩이부터 옮겨 고른 덩이끼리 서로 건너뛰지 않는다
    const indexes = ordered.map((_, index) => index).filter((index) => picked(ordered[index] as Unit));
    for (const index of step === 1 ? indexes.reverse() : indexes) {
      let target = index + step;
      // 지운 개체만 있는 덩이는 보이지 않으므로 건너뛴 칸으로 치지 않는다
      while (target >= 0 && target < ordered.length && (ordered[target] as Unit).every((element) => element.isDeleted)) target += step;
      if (target < 0 || target >= ordered.length || picked(ordered[target] as Unit)) continue;
      const [unit] = ordered.splice(index, 1);
      ordered.splice(target, 0, unit as Unit);
    }
  }
  return [...floor, ...ordered.flat()];
}

/** 고른 개체를 기준 개체 바로 앞(front)이나 뒤(back)로 옮긴 장면을 돌려준다(개체 목록에서 끌어 놓기) */
export function placeBeside(elements: readonly ExcalidrawElement[], selected: ReadonlySet<string>, anchorId: string, side: "front" | "back", isFloor: (element: ExcalidrawElement) => boolean): ExcalidrawElement[] {
  const floor = elements.filter(isFloor);
  const units = unitsOf(elements.filter((element) => !isFloor(element)));
  const picked = (unit: Unit): boolean => unit.some((element) => selected.has(element.id));
  const moving = units.filter(picked);
  const rest = units.filter((unit) => !picked(unit));
  const anchor = rest.findIndex((unit) => unit.some((element) => element.id === anchorId));
  if (moving.length === 0 || anchor < 0) return [...elements];
  rest.splice(side === "front" ? anchor + 1 : anchor, 0, ...moving);
  return [...floor, ...rest.flat()];
}

/** 묶음마다 안의 개체를 맨 위 개체 자리로 모은 장면(PPT 의 묶기). 묶음 안 순서와 다른 개체의 순서는 그대로다 */
export function stacked(elements: readonly ExcalidrawElement[], isFloor: (element: ExcalidrawElement) => boolean): ExcalidrawElement[] {
  return [...elements.filter(isFloor), ...unitsOf(elements.filter((element) => !isFloor(element))).flat()];
}

type Unit = readonly ExcalidrawElement[];

/**
 * 한 덩이로 움직이는 개체들: 가장 바깥 묶음(사용자 묶음·번호), 도형과 그 안 글(containerId), 아니면 개체 하나.
 * 덩이는 보이는 개체 중 맨 위 것의 자리에 선다. 덩이 안 순서는 지킨다
 */
function unitsOf(elements: readonly ExcalidrawElement[]): Unit[] {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const keyOf = (element: ExcalidrawElement): string => {
    const container = "containerId" in element ? element.containerId : null;
    const owner = typeof container === "string" ? byId.get(container) : undefined;
    if (owner !== undefined && owner !== element) return keyOf(owner);
    const group = element.groupIds.at(-1);
    return group === undefined ? `element:${element.id}` : `group:${group}`;
  };
  const units = new Map<string, { members: ExcalidrawElement[]; at: number; seen: boolean }>();
  elements.forEach((element, index) => {
    const key = keyOf(element);
    const unit = units.get(key) ?? { members: [], at: index, seen: false };
    unit.members.push(element);
    // 지운 개체는 보이지 않으므로 자리를 정하지 않는다(모두 지운 덩이는 마지막 개체 자리)
    if (!element.isDeleted || !unit.seen) unit.at = index;
    if (!element.isDeleted) unit.seen = true;
    units.set(key, unit);
  });
  return [...units.values()].sort((left, right) => left.at - right.at).map((unit) => unit.members);
}
