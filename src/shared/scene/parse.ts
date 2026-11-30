import { SCENE_ELEMENT_TYPES, type Point, type Scene, type SceneElement, type SceneRect, type Shape } from "./index.js";

/**
 * scene.json 을 읽는다. 모양이 하나라도 틀리면 장면 전체를 거부한다.
 * 조용히 버리면 다음 저장에서 표시가 사라지기 때문이다.
 */

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isPositive = (value: unknown): value is number => isNumber(value) && value > 0;
const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);
const isColorOrNull = (value: unknown): boolean => value === null || isColor(value);
const isOpacity = (value: unknown): boolean => value === undefined || (isNumber(value) && value > 0 && value <= 1);

function isRect(value: Json): boolean {
  return isNumber(value["x"]) && isNumber(value["y"]) && isPositive(value["w"]) && isPositive(value["h"]);
}

function isPoint(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 && isNumber(value[0]) && isNumber(value[1]);
}

function isShape(value: unknown): value is Shape {
  if (!isObject(value)) return false;
  switch (value["type"]) {
    case "rect":
      return isRect(value) && isColorOrNull(value["stroke"]) && isPositive(value["width"]) && isColorOrNull(value["fill"]) && isOpacity(value["fillOpacity"]);
    case "ellipse":
      return (
        isNumber(value["cx"]) && isNumber(value["cy"]) && isPositive(value["rx"]) && isPositive(value["ry"]) &&
        isColorOrNull(value["stroke"]) && isPositive(value["width"]) && isColorOrNull(value["fill"]) && isOpacity(value["fillOpacity"])
      );
    case "line":
    case "arrow":
    case "pen":
      return Array.isArray(value["points"]) && value["points"].length >= 2 && value["points"].every(isPoint) && isColor(value["stroke"]) && isPositive(value["width"]);
    case "highlight":
      return isRect(value) && isColor(value["fill"]) && isOpacity(value["opacity"]) && value["opacity"] !== undefined;
    case "text":
      return (
        isNumber(value["x"]) && isNumber(value["y"]) && typeof value["text"] === "string" && value["text"] !== "" &&
        isPositive(value["size"]) && isColor(value["color"]) && isColorOrNull(value["background"]) && isOpacity(value["backgroundOpacity"])
      );
    case "counter":
      return (
        isNumber(value["cx"]) && isNumber(value["cy"]) && Number.isInteger(value["value"]) && (value["value"] as number) > 0 &&
        isColor(value["fill"]) && isColor(value["textColor"]) && isPositive(value["size"])
      );
    case "mosaic":
      return isRect(value) && isPositive(value["block"]);
    case "blur":
      return isRect(value) && isPositive(value["radius"]);
    default:
      return false;
  }
}

const MAX_ELEMENTS = 5000;

/** Excalidraw 요소의 겉모양만 본다. 속까지는 엔진이 읽을 때 다시 맞춘다(restore) */
function isElement(value: unknown): value is SceneElement {
  return (
    isObject(value) &&
    typeof value["id"] === "string" &&
    value["id"] !== "" &&
    (SCENE_ELEMENT_TYPES as readonly unknown[]).includes(value["type"]) &&
    isNumber(value["x"]) &&
    isNumber(value["y"])
  );
}

export type ParseSceneResult = { readonly ok: true; readonly scene: Scene } | { readonly ok: false; readonly reason: string };

export function parseScene(text: string): ParseSceneResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: "JSON 이 아니다" };
  }
  if (!isObject(value) || (value["version"] !== 1 && value["version"] !== 2)) return { ok: false, reason: "알 수 없는 버전" };
  const base = value["base"];
  if (!isObject(base) || !isPositive(base["w"]) || !isPositive(base["h"])) return { ok: false, reason: "원본 크기가 없다" };
  const crop = value["crop"];
  if (crop !== null && !(isObject(crop) && isRect(crop))) return { ok: false, reason: "자르기 범위가 틀렸다" };
  if (value["version"] === 2) {
    const elements = value["elements"];
    if (!Array.isArray(elements)) return { ok: false, reason: "요소 목록이 없다" };
    if (elements.length > MAX_ELEMENTS) return { ok: false, reason: `요소가 너무 많다(${MAX_ELEMENTS}개까지)` };
    const broken = elements.findIndex((element) => !isElement(element));
    if (broken !== -1) return { ok: false, reason: `${broken + 1}번째 요소가 틀렸다` };
    return {
      ok: true,
      scene: { version: 2, base: { w: base["w"], h: base["h"] }, crop: crop as SceneRect | null, elements: elements as SceneElement[] },
    };
  }
  const shapes = value["shapes"];
  if (!Array.isArray(shapes)) return { ok: false, reason: "도형 목록이 없다" };
  const broken = shapes.findIndex((shape) => !isShape(shape));
  if (broken !== -1) return { ok: false, reason: `${broken + 1}번째 도형이 틀렸다` };
  return {
    ok: true,
    scene: { version: 1, base: { w: base["w"], h: base["h"] }, crop: crop as SceneRect | null, shapes: shapes as Shape[] },
  };
}
