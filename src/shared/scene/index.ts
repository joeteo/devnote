/**
 * 이미지 편집의 저장 형식. `assets/<이미지 ID>/scene.json` 한 파일이다.
 * 도형 좌표는 언제나 원본 이미지 기준이다(설계서 5절).
 */

export const SCENE_VERSION = 1;

export interface SceneRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Scene {
  readonly version: typeof SCENE_VERSION;
  readonly base: { readonly w: number; readonly h: number };
  /** 자르기 범위. null 이면 전체 이미지. */
  readonly crop: SceneRect | null;
  readonly shapes: readonly unknown[];
}

export function emptyScene(width: number, height: number): Scene {
  return { version: SCENE_VERSION, base: { w: width, h: height }, crop: null, shapes: [] };
}

/** 같은 장면이면 늘 같은 바이트. git diff 로 읽을 수 있게 들여쓴다. */
export function serializeScene(scene: Scene): string {
  return `${JSON.stringify(scene, null, 2)}\n`;
}
