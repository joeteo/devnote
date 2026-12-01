import { serializeScene, type Scene } from "@shared/scene/index.js";

/**
 * 앱을 켜 둔 동안 이미지마다 지난 편집 결과를 기억한다(설계서 5.2). 다시 열면 지난 편집들이 되돌리기 기록으로 이어진다.
 * 앱을 다시 켜면 비어 있다. 파일이 바깥에서 바뀌었으면(마지막 결과와 다르면) 기억을 버린다.
 */

/** 이미지마다 기억하는 편집 결과 수(처음 장면 포함) */
const LIMIT = 20;

const past = new Map<string, Scene[]>();

/** 지금 장면에 이르기까지의 지난 장면들(오래된 것부터, 지금 장면은 빼고). 이어 줄 기록이 없으면 빈 목록 */
export function pastScenes(imageId: string, current: Scene): readonly Scene[] {
  const scenes = past.get(imageId);
  const last = scenes?.at(-1);
  if (scenes === undefined || last === undefined || serializeScene(last) !== serializeScene(current)) {
    past.delete(imageId);
    return [];
  }
  return scenes.slice(0, -1);
}

/** 편집을 저장했다. before 는 열 때의 장면, after 는 저장한 장면 */
export function rememberEdit(imageId: string, before: Scene, after: Scene): void {
  const scenes = past.get(imageId);
  const last = scenes?.at(-1);
  const next = scenes !== undefined && last !== undefined && serializeScene(last) === serializeScene(before) ? [...scenes, after] : [before, after];
  past.set(imageId, next.slice(-LIMIT));
}
