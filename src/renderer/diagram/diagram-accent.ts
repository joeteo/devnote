import { DIAGRAM_ACCENTS } from "./diagram-theme.js";

/**
 * 흐름도 도형의 강조 색(설계서 9.5절). 옅은 채우기와 진한 테두리를 style 줄 하나로 바꾼다.
 * 시퀀스에는 Mermaid 에 도형별 색 문법이 없다.
 */

export type Accent = (typeof DIAGRAM_ACCENTS)[number];

/** 칠할 흐름도 도형 */
export interface AccentTarget {
  readonly id: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function styleLine(id: string): RegExp {
  return new RegExp(`^\\s*style\\s+${escapeRegExp(id)}\\s`);
}

/** 도형의 강조 줄을 바꾼다(null 이면 지운다) */
export function withAccent(code: string, target: AccentTarget, accent: Accent | null): string {
  const lines = code.split("\n").filter((line) => !styleLine(target.id).test(line));
  if (accent !== null) lines.push(`  style ${target.id} fill:${accent.fill},stroke:${accent.stroke}`);
  return lines.join("\n");
}

/** 지금 칠한 강조 색(없으면 null) */
export function accentOf(code: string, target: AccentTarget): Accent | null {
  const style = code.split("\n").find((line) => styleLine(target.id).test(line));
  return DIAGRAM_ACCENTS.find((accent) => style?.includes(`fill:${accent.fill}`) === true) ?? null;
}

/** Visimer 가 고른 것(entity id) 중 칠할 수 있는 것: 흐름도 도형(node:ID) */
export function accentTargetOfEntity(entityId: string): AccentTarget | null {
  return entityId.startsWith("node:") ? { id: entityId.slice(5) } : null;
}
