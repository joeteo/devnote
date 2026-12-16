import type { Node as PmNode } from "@tiptap/pm/model";
import { Fragment } from "@tiptap/pm/model";
import { serializeScene, type Scene } from "@shared/scene/index.js";
import { compositeUrl } from "../editor/asset-versions.js";
import type { SceneImage, SceneMark } from "../editor/figure.js";
import { renderScene } from "../editor/scene-render.js";

/** 버전 기록 미리보기의 이미지: 버전마다 남은 장면을 문서에 적고, 그 장면으로 그린 그림을 준다(설계서 7.1절) */

/** 이미지 ID → 장면(scene.json 내용) */
export type SceneKeys = ReadonlyMap<string, string>;

export function sceneKeysOf(scenes: readonly { readonly imageId: string; readonly scene: Scene }[]): SceneKeys {
  return new Map(scenes.map(({ imageId, scene }) => [imageId, serializeScene(scene)]));
}

/** 이미지 ID → 바뀐 개체의 자리 */
export type SceneMarks = ReadonlyMap<string, readonly SceneMark[]>;

/** 두 버전에서 장면이 다른 이미지마다 바뀐 개체의 자리를 찾는다. 장면이 같으면 엔진을 읽지 않는다 */
export async function changedMarks(older: SceneKeys, newer: SceneKeys): Promise<{ readonly older: SceneMarks; readonly newer: SceneMarks }> {
  const edited = [...newer].flatMap(([imageId, after]) => {
    const before = older.get(imageId);
    return before === undefined || before === after ? [] : [{ imageId, before, after }];
  });
  const marks = { older: new Map<string, readonly SceneMark[]>(), newer: new Map<string, readonly SceneMark[]>() };
  if (edited.length === 0) return marks;
  const { sceneChanges } = await import("../image-editor/scene-changes.js");
  for (const { imageId, before, after } of edited) {
    const changes = sceneChanges(JSON.parse(before) as Scene, JSON.parse(after) as Scene);
    marks.older.set(imageId, changes.older);
    marks.newer.set(imageId, changes.newer);
  }
  return marks;
}

/** 문서의 이미지 블록마다 그때의 장면과 바뀐 자리(marks)를 적는다. 장면이 남지 않은 이미지는 다른 쪽(other)의 장면으로 두어 바뀐 것으로 보지 않는다 */
export function withSceneKeys(node: PmNode, scenes: SceneKeys, other: SceneKeys, marks: SceneMarks = new Map()): PmNode {
  if (node.type.name === "figure") {
    const imageId = node.attrs["imageId"] as string;
    return node.type.create({ ...node.attrs, sceneKey: scenes.get(imageId) ?? other.get(imageId) ?? null, sceneMarks: marks.get(imageId) ?? null }, node.content, node.marks);
  }
  if (node.isLeaf || node.isTextblock) return node;
  const children: PmNode[] = [];
  node.forEach((child) => children.push(withSceneKeys(child, scenes, other, marks)));
  return node.copy(Fragment.from(children));
}

/** 장면으로 그린 그림을 기억하며 준다. 지금 파일과 같은 장면이면 그리지 않고 파일을 가리킨다. 한 장씩 차례로 그린다 */
export function createSceneImages(onError: (cause: unknown) => void): SceneImage {
  const drawn = new Map<string, Promise<string | null>>();
  let queue: Promise<unknown> = Promise.resolve();
  const draw = async (imageId: string, sceneKey: string): Promise<string | null> => {
    const current = await window.devnote.vault.readScene(imageId).catch(() => null);
    if (current !== null && serializeScene(current) === sceneKey) return null;
    return pngDataUrl(await renderScene(imageId, JSON.parse(sceneKey) as Scene));
  };
  return async (imageId, sceneKey) => {
    const key = imageId + "\n" + sceneKey;
    let image = drawn.get(key);
    if (image === undefined) {
      image = queue.then(() => draw(imageId, sceneKey));
      queue = image.catch(onError);
      drawn.set(key, image);
    }
    return (await image) ?? compositeUrl(imageId);
  };
}

function pngDataUrl(png: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("FileReader"));
    reader.readAsDataURL(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }));
  });
}
