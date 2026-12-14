import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { counterGroupOf } from "./counter-shape.js";
import { roleOf } from "./effects.js";

/** 개체 목록에 보이는 종류(도구 이름을 그대로 쓴다. picture 는 넣은 그림) */
export type ObjectKind = "rect" | "ellipse" | "diamond" | "arrow" | "line" | "pen" | "highlight" | "text" | "counter" | "mosaic" | "blur" | "picture";

/** 개체 목록 한 줄. memberIds 는 함께 고르고 옮길 요소(도형 안 글·번호의 글) */
export interface ObjectItem {
  readonly id: string;
  readonly kind: ObjectKind;
  readonly text: string | null;
  readonly color: string | null;
  readonly memberIds: readonly string[];
}

/** 개체 목록. 맨 앞(나중에 그리는 것)이 첫 줄이다. 바탕(isFloor)과 도형·선 안의 글은 따로 줄을 두지 않는다 */
export function objectItems(elements: readonly ExcalidrawElement[], isFloor: (element: ExcalidrawElement) => boolean): ObjectItem[] {
  const live = elements.filter((element) => !element.isDeleted && !isFloor(element));
  const ids = new Set(live.map((element) => element.id));
  const inner = new Map<string, ExcalidrawElement[]>();
  for (const element of live) {
    const container = element.type === "text" ? element.containerId : null;
    if (container !== null && ids.has(container)) inner.set(container, [...(inner.get(container) ?? []), element]);
  }
  const counterGroups = new Map<string, ExcalidrawElement[]>();
  for (const element of live) {
    const group = counterGroupOf(element);
    if (group !== undefined) counterGroups.set(group, [...(counterGroups.get(group) ?? []), element]);
  }
  const items: ObjectItem[] = [];
  for (const element of live) {
    if (element.type === "text" && element.containerId !== null && ids.has(element.containerId)) continue;
    const kind = kindOf(element);
    if (kind === null) continue;
    const group = counterGroupOf(element);
    const counterMembers = kind === "counter" && group !== undefined ? (counterGroups.get(group) ?? []) : [];
    // 번호는 동그라미 한 줄로 보인다(글은 그 줄에 든다)
    if (roleOf(element) === "counter" && element.type === "text" && counterMembers.some((member) => member.type !== "text")) continue;
    const texts = kind === "counter" ? counterMembers.filter((member) => member.type === "text") : element.type === "text" ? [element] : (inner.get(element.id) ?? []);
    const label = texts.map((text) => (text.type === "text" ? text.originalText : "")).join(" ").replace(/\s+/g, " ").trim();
    const members = [element, ...(inner.get(element.id) ?? []), ...counterMembers.filter((member) => member.id !== element.id)];
    items.push({ id: element.id, kind, text: label === "" ? null : label, color: colorOf(element), memberIds: [...new Set(members.map((member) => member.id))] });
  }
  return items.reverse();
}

function kindOf(element: ExcalidrawElement): ObjectKind | null {
  const role = roleOf(element);
  if (role === "counter" || role === "mosaic" || role === "blur" || role === "highlight") return role;
  if (role === "line") return "line";
  if (role === "textbox") return "text";
  switch (element.type) {
    case "rectangle":
      return "rect";
    case "ellipse":
    case "diamond":
    case "line":
    case "arrow":
    case "text":
      return element.type;
    case "freedraw":
      return "pen";
    case "image":
      return "picture";
    default:
      return null;
  }
}

/** 줄 앞에 보일 색(채우기가 있으면 채우기 색, 없으면 선 색) */
function colorOf(element: ExcalidrawElement): string | null {
  if (element.type === "image") return null;
  const fill = element.backgroundColor;
  return fill !== "transparent" && fill !== "" ? fill : element.strokeColor;
}
