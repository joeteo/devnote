import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { counterGroupOf } from "./counter-shape.js";

type Element = ExcalidrawElement;

/** 사용자가 묶은 가장 바깥 묶음. 번호(동그라미+숫자) 자체의 묶음은 셈하지 않는다 */
export function userGroupOf(element: Element): string | undefined {
  const own = counterGroupOf(element);
  return element.groupIds.filter((group) => group !== own).at(-1);
}

/** 한 덩어리로 움직이는 단위(사용자 묶음 > 번호 > 도형 안 글은 그 도형 > 요소 하나) */
function unitOf(element: Element): string {
  return userGroupOf(element) ?? counterGroupOf(element) ?? (element.type === "text" && element.containerId !== null ? element.containerId : element.id);
}

/** 사용자가 보는 개체 수. 번호는 동그라미와 숫자를 합쳐 하나다 */
export function objectCount(picked: readonly Element[]): number {
  return new Set(picked.map((element) => counterGroupOf(element) ?? element.id)).size;
}

/** 고른 것으로 묶을 수 있는지(덩어리가 둘 이상), 풀 묶음이 있는지 */
export function groupingOf(picked: readonly Element[]): { readonly canGroup: boolean; readonly canUngroup: boolean } {
  return { canGroup: new Set(picked.map(unitOf)).size > 1, canUngroup: picked.some((element) => userGroupOf(element) !== undefined) };
}

/** 고른 요소와 그 안의 글에 새 묶음을 바깥으로 더한다. 바뀐 요소의 groupIds 를 돌려준다 */
export function groupedIds(elements: readonly Element[], pickedIds: ReadonlySet<string>, group: string): Map<string, readonly string[]> {
  const members = withInnerTexts(elements, pickedIds);
  return new Map(elements.filter((element) => members.has(element.id)).map((element) => [element.id, [...element.groupIds, group]]));
}

/** 고른 요소가 든 사용자 묶음을 한 겹(가장 바깥) 푼다. 같은 묶음의 다른 요소도 함께 푼다 */
export function ungroupedIds(elements: readonly Element[], pickedIds: ReadonlySet<string>): Map<string, readonly string[]> {
  const groups = new Set(elements.filter((element) => pickedIds.has(element.id)).map(userGroupOf).filter((group): group is string => group !== undefined));
  return new Map(
    elements
      .filter((element) => { const group = userGroupOf(element); return group !== undefined && groups.has(group); })
      .map((element) => [element.id, element.groupIds.filter((group) => !groups.has(group))]),
  );
}

function withInnerTexts(elements: readonly Element[], ids: ReadonlySet<string>): Set<string> {
  const members = new Set(ids);
  for (const element of elements) if (element.type === "text" && element.containerId !== null && ids.has(element.containerId)) members.add(element.id);
  return members;
}
