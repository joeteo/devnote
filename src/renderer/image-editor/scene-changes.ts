import { getCommonBounds } from "@excalidraw/excalidraw";
import type { Scene } from "@shared/scene/index.js";
import type { SceneMark } from "../editor/figure.js";
import { resultArea, sceneElements } from "./excalidraw-scene.js";
import { changedObjects, type ChangedObject } from "./object-changes.js";

/** 두 장면에서 달라진 개체의 자리. 저마다 자기 결과 그림에 대한 비율(0~1)이다 */
export function sceneChanges(older: Scene, newer: Scene): { readonly older: readonly SceneMark[]; readonly newer: readonly SceneMark[] } {
  const before = sceneElements(older).filter((element) => !element.isDeleted);
  const after = sceneElements(newer).filter((element) => !element.isDeleted);
  const changes = changedObjects(before, after);
  return {
    older: marksOf(changes.older, resultArea(older.base, before, older.crop)),
    newer: marksOf(changes.newer, resultArea(newer.base, after, newer.crop)),
  };
}

/** 잘라 낸 바깥은 빼고, 걸친 것은 그림 안까지만 둔다 */
function marksOf(objects: readonly ChangedObject[], area: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }): SceneMark[] {
  return objects.flatMap((object) => {
    const [minX, minY, maxX, maxY] = getCommonBounds(object);
    const left = Math.max(0, (minX - area.x) / area.w);
    const top = Math.max(0, (minY - area.y) / area.h);
    const right = Math.min(1, (maxX - area.x) / area.w);
    const bottom = Math.min(1, (maxY - area.y) / area.h);
    return right >= left && bottom >= top ? [{ x: left, y: top, w: right - left, h: bottom - top }] : [];
  });
}
