import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AnnotationPlan } from "./scenes.js";
import { ROOT } from "./recorder.js";

/**
 * 소개 사이트 저장소(devnote-site)의 위치와, 그 저장소에 둔 장면 재료.
 * 붙여 넣을 캡처는 앱 저장소(공개)에 개인 경로를 남기지 않으려고 사이트 쪽 media-src 에 둔다.
 * 위치는 DEVNOTE_SITE, 없으면 이 저장소 옆의 devnote-site
 */
export const SITE = process.env["DEVNOTE_SITE"] ?? resolve(ROOT, "..", "devnote-site");

/** media-src 의 캡처(언어와 관계없는 데이터시트 그림) */
export function siteCapture(name: string): Promise<Buffer> {
  return readFile(join(SITE, "media-src", name));
}

/** 데이터시트 그림(733×476)에 표시하기. 좌표는 그림 위의 비율 */
export const DATASHEET_ANNOTATION: AnnotationPlan = {
  size: [733, 476],
  box: [[0.31, 0.6], [0.72, 0.95]],
  note: { at: [0.4, 0.29], arrow: [[0.52, 0.37], [0.52, 0.59]] },
  numbers: [[0.12, 0.73], [0.42, 0.56], [0.95, 0.73]],
  highlight: [[0.04, 0.245], [0.16, 0.245]],
  mosaic: [[0.87, 0.95], [0.985, 0.995]],
};
