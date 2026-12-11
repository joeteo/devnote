import { convertToExcalidrawElements, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { SCENE_VERSION, type Scene, type SceneElement, type SceneSize, type SceneV2 } from "@shared/scene/index.js";
import { markViews, nextCounterValue, partsOf, resolveTarget, type MarkView } from "@shared/scene/mark-views.js";
import { MarkProblems, readMark, type Mark, type MarkEdits, type MarkPatch } from "@shared/scene/marks.js";
import { centerCounterLabels } from "./counter-labels.js";
import { fitBoundText, placeBoundText } from "./engine.js";
import { sceneElements } from "./excalidraw-scene.js";
import { BOUND_TEXT_PADDING, isConnectorMark, markSkeletons } from "./mark-skeletons.js";
import { connectorOf, isBindable, layoutConnectors, boundIdOf } from "./connectors.js";
import { imageScale } from "./style.js";

/**
 * AI 의 표시 고치기(지우기·고치기·더하기·자르기)를 장면에 입힌다(설계서 11.4절). 숨은 창에서 엔진으로 글자를 잰다.
 * 고치기는 준 칸만 바꾼다: 자리만 주면 모양 그대로 옮기고, 그 밖의 칸은 표시를 다시 만들되 요소 ID·묶음·회전은 그대로 둔다.
 * 틀린 곳이 하나라도 있으면 모두 모아 던진다(아무것도 쓰지 않는다).
 */

type Element = ExcalidrawElement;

const SANS = 2;

function randomGroup(): string {
  return `counter-${Date.now().toString(36)}-${Math.round(Math.random() * 1e9).toString(36)}`;
}

/** 글에 맞춘 상자 폭(줄 바꿈 없이 잰 글 폭 + 여백) */
function fittedWidth(text: ExcalidrawTextElement): number {
  const [measured] = convertToExcalidrawElements([{ type: "text", x: 0, y: 0, text: text.originalText, fontSize: text.fontSize, fontFamily: SANS } as never]);
  return Math.ceil((measured?.width ?? text.width) + BOUND_TEXT_PADDING * 2 + 2);
}

/** 주 요소의 ID 를 바꾼다(딸린 글의 상자 ID 도) */
function renamed(elements: readonly Element[], id: string): Element[] {
  const old = elements[0]?.id;
  if (old === undefined || old === id) return [...elements];
  return elements.map((element) => {
    const next = { ...element } as Record<string, unknown>;
    if (element.id === old) next["id"] = id;
    if (element.type === "text" && (element as ExcalidrawTextElement).containerId === old) next["containerId"] = id;
    return next as unknown as Element;
  });
}

/** 연결선 끝을 표시 이름의 도형에 묶어 둔다. 경로는 모든 표시를 만든 뒤 layoutConnectors 가 그린다 */
function anchored(elements: Element[], mark: Mark): Element[] {
  if (!isConnectorMark(mark) || (mark.type !== "arrow" && mark.type !== "line")) return elements;
  const [arrow, ...rest] = elements;
  if (arrow === undefined) return elements;
  const binding = (id: string | undefined) => (id === undefined ? null : { elementId: id, focus: 0, gap: 0 });
  return [{ ...arrow, startBinding: binding(mark.start?.id), endBinding: binding(mark.end?.id) } as Element, ...rest];
}

/** 표시 하나를 요소로 만든다. 번호는 숫자를 가운데로, 텍스트 상자는 글을 재어 상자를 맞춘다. 이름(id)을 주면 주 요소의 ID 가 된다 */
export function markElements(mark: Mark, base: SceneSize, counterValue: number): Element[] {
  const elements = madeElements(mark, base, counterValue);
  return anchored(mark.id === undefined ? elements : renamed(elements, mark.id), mark);
}

function madeElements(mark: Mark, base: SceneSize, counterValue: number): Element[] {
  const made = convertToExcalidrawElements(markSkeletons(mark, base, counterValue, randomGroup()) as never, { regenerateIds: true }) as Element[];
  if (mark.type === "counter") return centerCounterLabels(made);
  if (mark.type !== "text") return made;
  const box = made.find((element) => element.type === "rectangle");
  const text = made.find((element): element is ExcalidrawTextElement => element.type === "text");
  if (box === undefined || text === undefined) return made;
  const sized = mark.w === undefined ? { ...box, width: fittedWidth(text) } : box;
  const fitted = fitBoundText(sized as Element, text);
  return [fitted.container, fitted.text];
}

function translated(element: Element, dx: number, dy: number): Element {
  return { ...element, x: element.x + dx, y: element.y + dy, version: element.version + 1 } as Element;
}

/** 새로 만든 요소에 옛 요소의 정체(ID·묶음·회전·연결)를 입힌다 */
function keepIdentity(fresh: Element, old: Element | undefined, ids: ReadonlyMap<string, string>): Element {
  const mapped = (id: string | null | undefined): string | null => (id === null || id === undefined ? null : (ids.get(id) ?? id));
  const bound = fresh.boundElements?.map((item) => ({ ...item, id: mapped(item.id) ?? item.id })) ?? null;
  const base = {
    ...fresh,
    id: mapped(fresh.id) ?? fresh.id,
    boundElements: bound,
    ...(fresh.type === "text" ? { containerId: mapped((fresh as ExcalidrawTextElement).containerId) } : {}),
  } as Element;
  if (old === undefined) return base;
  return { ...base, groupIds: old.groupIds, angle: old.angle, version: old.version + 1, seed: old.seed } as Element;
}

const MOVE_KEYS = new Set(["x", "y"]);

class Editing {
  elements: Element[];

  constructor(
    elements: readonly Element[],
    private readonly base: SceneSize,
    private readonly problems: MarkProblems,
  ) {
    this.elements = [...elements];
  }

  private replace(oldParts: readonly Element[], fresh: readonly Element[]): void {
    const at = this.elements.findIndex((element) => element.id === oldParts[0]?.id);
    const gone = new Set(oldParts.map((element) => element.id));
    const rest = this.elements.filter((element) => !gone.has(element.id));
    rest.splice(at < 0 ? rest.length : Math.min(at, rest.length), 0, ...fresh);
    this.elements = rest;
  }

  remove(id: string): void {
    const owner = this.elements.find((element) => element.id === id);
    if (owner === undefined) return;
    const gone = new Set(partsOf(this.elements as never, owner as never).map((element) => element.id));
    this.elements = this.elements.filter((element) => !gone.has(element.id));
  }

  add(mark: Mark, path: string): void {
    if (mark.id !== undefined && this.elements.some((element) => element.id === mark.id)) {
      this.problems.add(`${path}.id`, `"${mark.id}" is already used by another mark`);
      return;
    }
    this.elements.push(...markElements(mark, this.base, nextCounterValue(this.elements as never)));
  }

  /** 연결선이 가리키는 도형을 확인하고 경로를 다시 그린다 */
  connect(): void {
    const live = new Map(this.elements.map((element) => [element.id, element]));
    for (const element of this.elements) {
      if (connectorOf(element) === null) continue;
      for (const end of ["start", "end"] as const) {
        const id = boundIdOf(element, end);
        if (id === null) continue;
        const target = live.get(id);
        if (target === undefined) this.problems.add(`connector ${element.id}`, `${end === "start" ? "from" : "to"} points to "${id}", but no mark has that id`);
        else if (!isBindable(target)) this.problems.add(`connector ${element.id}`, `${end === "start" ? "from" : "to"} points to "${id}", which isn't a rect, ellipse, diamond or text box`);
      }
    }
    if (this.problems.items.length > 0) return;
    const changed = new Map(layoutConnectors(this.elements, connectorGap(this.base)).map((element) => [element.id, element]));
    this.elements = this.elements.map((element) => changed.get(element.id) ?? element);
  }

  update(id: string, patch: MarkPatch, path: string): void {
    const owner = this.elements.find((element) => element.id === id);
    if (owner === undefined) return;
    const parts = partsOf(this.elements as never, owner as never) as unknown as Element[];
    const view = markViews(this.elements as never).find((item) => item.id === id);
    if (view === undefined) return;
    const { target: _target, ...fields } = patch;
    const keys = Object.keys(fields);
    // 자리만 바꾸면 모양 그대로 옮긴다(손으로 그은 형광펜·회전한 상자도 그대로)
    if (keys.every((key) => MOVE_KEYS.has(key)) && "x" in view) {
      const dx = typeof fields["x"] === "number" ? fields["x"] - view.x : 0;
      const dy = typeof fields["y"] === "number" ? fields["y"] - view.y : 0;
      if (keys.some((key) => typeof fields[key] !== "number" || !Number.isFinite(fields[key]))) {
        this.problems.add(path, "x and y must be numbers");
        return;
      }
      this.replace(parts, parts.map((element) => translated(element, dx, dy)));
      return;
    }
    if (view.type === "other") {
      this.problems.add(path, `this mark (${view.kind}) can only be moved (x, y) or removed`);
      return;
    }
    if ("type" in fields && fields["type"] !== view.type) {
      this.problems.add(path, "can't change a mark's type; remove it and add a new one");
      return;
    }
    if (view.type === "highlight" && keys.every((key) => key === "color")) {
      const merged = readMark({ ...withoutId(view), ...fields }, path, this.problems);
      if (merged?.type === "highlight") this.replace(parts, [{ ...owner, strokeColor: merged.color ?? owner.strokeColor, version: owner.version + 1 } as Element]);
      return;
    }
    const start: Record<string, unknown> = { ...withoutId(view) };
    // 묶인 선은 점 대신 끝(from·to)으로 다시 만든다. 점을 새로 주면 묶음을 푼다
    if ("points" in fields) {
      delete start["from"];
      delete start["to"];
    } else if ("from" in start || "to" in start || "from" in fields || "to" in fields) {
      const points = (view as { readonly points?: readonly (readonly [number, number])[] }).points ?? [];
      delete start["points"];
      start["from"] = start["from"] ?? points[0];
      start["to"] = start["to"] ?? points.at(-1);
    }
    if ("kind" in fields && fields["kind"] !== "curved") delete start["bend"];
    if ("text" in view && view.text === "") delete start["text"];
    // 글이나 글자 크기를 바꾸면서 상자 크기를 주지 않으면 새 글에 상자를 다시 맞춘다
    if (view.type === "text" && ("text" in fields || "size" in fields)) {
      if (!("w" in fields)) delete start["w"];
      if (!("h" in fields)) delete start["h"];
    }
    const merged = readMark({ ...start, ...fields }, path, this.problems);
    if (merged === undefined) return;
    const fresh = markElements(merged, this.base, view.type === "counter" ? (view.number ?? 1) : 1);
    // 새 요소 ID → 옛 요소 ID(주 요소끼리, 딸린 글끼리)
    const ids = new Map<string, string>();
    fresh.forEach((element, index) => {
      const old = parts[index];
      if (old !== undefined && old.type === element.type) ids.set(element.id, old.id);
    });
    let kept = fresh.map((element, index) => keepIdentity(element, parts[index]?.type === element.type ? parts[index] : undefined, ids));
    // 상자 글의 세로 맞춤은 표시 형식에 없다. 사용자가 고른 것을 남긴다
    const oldText = parts.find((element): element is ExcalidrawTextElement => element.type === "text");
    const container = kept.find((element) => element.type === "rectangle");
    if (view.type === "text" && oldText !== undefined && container !== undefined) {
      kept = kept.map((element) => (element.type === "text" ? placeBoundText(container, { ...(element as ExcalidrawTextElement), verticalAlign: oldText.verticalAlign } as ExcalidrawTextElement) : element));
    }
    this.replace(parts, kept);
  }
}

/** 연결선 끝과 도형 사이 틈(노트에 보이는 4px) */
export function connectorGap(base: SceneSize): number {
  return 4 * imageScale(base);
}

function withoutId(view: MarkView): Record<string, unknown> {
  const { id: _id, ...rest } = view;
  return rest;
}

/** 고치기를 입힌 새 장면. 버전 1 장면은 버전 2 로 바뀐다 */
export function applyMarkEdits(scene: Scene, edits: MarkEdits): SceneV2 {
  const problems = new MarkProblems();
  const original = sceneElements(scene).filter((element) => !element.isDeleted);
  // 가리키는 값(ID·번호)은 고치기 전 그림으로 푼다
  const resolve = (target: MarkPatch["target"], path: string): string | null => {
    try {
      return resolveTarget(original as unknown as SceneElement[], target).id;
    } catch (cause) {
      problems.add(path, cause instanceof Error ? cause.message : String(cause));
      return null;
    }
  };
  const removals = edits.remove.map((target, index) => resolve(target, `remove[${index}]`));
  const updates = edits.update.map((patch, index) => ({ id: resolve(patch.target, `update[${index}].target`), patch, path: `update[${index}]` }));
  const editing = new Editing(edits.clear ? [] : original, scene.base, problems);
  for (const id of removals) if (id !== null) editing.remove(id);
  for (const { id, patch, path } of updates) if (id !== null) editing.update(id, patch, path);
  edits.add.forEach((mark, index) => editing.add(mark, `add[${index}]`));
  if (problems.items.length === 0) editing.connect();
  if (problems.items.length > 0) throw new Error(problems.items.join("\n"));
  const elements = restoreElements(editing.elements as never, null, { repairBindings: true }).filter((element) => !element.isDeleted);
  return {
    version: SCENE_VERSION,
    base: scene.base,
    crop: edits.crop === undefined ? scene.crop : edits.crop,
    elements: elements as unknown as SceneElement[],
    ...(scene.version === 2 && scene.canvas === true ? { canvas: true as const } : {}),
  };
}
