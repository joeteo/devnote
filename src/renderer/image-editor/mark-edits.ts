import { convertToExcalidrawElements, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { SCENE_VERSION, type Scene, type SceneElement, type SceneSize, type SceneV2 } from "@shared/scene/index.js";
import { markViews, nextCounterValue, partsOf, resolveTarget, type MarkView } from "@shared/scene/mark-views.js";
import { MarkProblems, readMark, type Mark, type MarkEdits, type MarkPatch } from "@shared/scene/marks.js";
import { centerCounterLabels } from "./counter-labels.js";
import { fitBoundText, placeBoundText } from "./engine.js";
import { sceneElements } from "./excalidraw-scene.js";
import { BOUND_TEXT_PADDING, markSkeletons } from "./mark-skeletons.js";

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

/** 표시 하나를 요소로 만든다. 번호는 숫자를 가운데로, 텍스트 상자는 글을 재어 상자를 맞춘다 */
export function markElements(mark: Mark, base: SceneSize, counterValue: number, noteWidth: number): Element[] {
  const made = convertToExcalidrawElements(markSkeletons(mark, base, counterValue, randomGroup(), noteWidth) as never, { regenerateIds: true }) as Element[];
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
    private readonly noteWidth: number,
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

  add(mark: Mark): void {
    this.elements.push(...markElements(mark, this.base, nextCounterValue(this.elements as never), this.noteWidth));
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
    if ("from" in fields || "to" in fields) {
      const points = (view as { readonly points?: readonly (readonly [number, number])[] }).points ?? [];
      delete start["points"];
      start["from"] = points[0];
      start["to"] = points.at(-1);
    }
    if ("text" in view && view.text === "") delete start["text"];
    // 글이나 글자 크기를 바꾸면서 상자 크기를 주지 않으면 새 글에 상자를 다시 맞춘다
    if (view.type === "text" && ("text" in fields || "size" in fields)) {
      if (!("w" in fields)) delete start["w"];
      if (!("h" in fields)) delete start["h"];
    }
    const merged = readMark({ ...start, ...fields }, path, this.problems);
    if (merged === undefined) return;
    const fresh = markElements(merged, this.base, view.type === "counter" ? (view.number ?? 1) : 1, this.noteWidth);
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

function withoutId(view: MarkView): Record<string, unknown> {
  const { id: _id, ...rest } = view;
  return rest;
}

/** 고치기를 입힌 새 장면. 버전 1 장면은 버전 2 로 바뀐다. 새 표시의 굵기·크기는 그림을 보이는 노트 폭 기준 */
export function applyMarkEdits(scene: Scene, edits: MarkEdits, noteWidth: number): SceneV2 {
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
  const editing = new Editing(edits.clear ? [] : original, scene.base, noteWidth, problems);
  for (const id of removals) if (id !== null) editing.remove(id);
  for (const { id, patch, path } of updates) if (id !== null) editing.update(id, patch, path);
  for (const mark of edits.add) editing.add(mark);
  if (problems.items.length > 0) throw new Error(problems.items.join("\n"));
  const elements = restoreElements(editing.elements as never, null, { repairBindings: true }).filter((element) => !element.isDeleted);
  return {
    version: SCENE_VERSION,
    base: scene.base,
    crop: edits.crop === undefined ? scene.crop : edits.crop,
    elements: elements as unknown as SceneElement[],
  };
}
