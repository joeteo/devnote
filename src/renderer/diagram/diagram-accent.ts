import { DIAGRAM_ACCENTS } from "./diagram-theme.js";

/**
 * 강조 색 칠하기(설계서 9.5절). 옅은 채우기와 진한 테두리를 한 번에 바꾼다.
 * 흐름도 도형·블록 칸은 style 줄, 상태는 classDef 와 class 줄로 칠한다(상태에는 style 문법이 없다).
 * 시퀀스·패킷에는 Mermaid 에 도형별 색 문법이 없다.
 */

export type Accent = (typeof DIAGRAM_ACCENTS)[number];

/** 칠할 대상. style: 흐름도 도형·블록 칸, class: 상태 */
export interface AccentTarget {
  readonly via: "style" | "class";
  readonly id: string;
}

const CLASS_PREFIX = "accent";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function styleLine(id: string): RegExp {
  return new RegExp(`^\\s*style\\s+${escapeRegExp(id)}\\s`);
}

function classLine(id: string): RegExp {
  return new RegExp(`^\\s*class\\s+${escapeRegExp(id)}\\s+(${CLASS_PREFIX}\\d+)\\s*$`);
}

/** 대상의 강조 줄을 바꾼다(null 이면 지운다). 상태는 쓰는 classDef 만 남긴다 */
export function withAccent(code: string, target: AccentTarget, accent: Accent | null): string {
  if (target.via === "style") {
    const lines = code.split("\n").filter((line) => !styleLine(target.id).test(line));
    if (accent !== null) lines.push(`  style ${target.id} fill:${accent.fill},stroke:${accent.stroke}`);
    return lines.join("\n");
  }
  let lines = code.split("\n").filter((line) => !classLine(target.id).test(line));
  if (accent !== null) lines.push(`  class ${target.id} ${CLASS_PREFIX}${DIAGRAM_ACCENTS.indexOf(accent)}`);
  const used = new Set(lines.flatMap((line) => /^\s*class\s+\S+\s+(accent\d+)\s*$/.exec(line)?.slice(1) ?? []));
  lines = lines.filter((line) => {
    const defined = /^\s*classDef\s+(accent\d+)\s/.exec(line)?.[1];
    return defined === undefined || used.has(defined);
  });
  for (const name of used) {
    if (lines.some((line) => new RegExp(`^\\s*classDef\\s+${name}\\s`).test(line))) continue;
    const picked = DIAGRAM_ACCENTS[Number(name.slice(CLASS_PREFIX.length))];
    if (picked !== undefined) lines.push(`  classDef ${name} fill:${picked.fill},stroke:${picked.stroke}`);
  }
  return lines.join("\n");
}

/** 지금 칠한 강조 색(없으면 null) */
export function accentOf(code: string, target: AccentTarget): Accent | null {
  const lines = code.split("\n");
  if (target.via === "style") {
    const style = lines.find((line) => styleLine(target.id).test(line));
    return DIAGRAM_ACCENTS.find((accent) => style?.includes(`fill:${accent.fill}`) === true) ?? null;
  }
  const name = lines.map((line) => classLine(target.id).exec(line)?.[1]).find((value) => value !== undefined);
  return name === undefined ? null : DIAGRAM_ACCENTS[Number(name.slice(CLASS_PREFIX.length))] ?? null;
}

/** Visimer 가 고른 것(entity id) 중 칠할 수 있는 것: 흐름도 도형(node:ID)·상태(state:ID) */
export function accentTargetOfEntity(entityId: string): AccentTarget | null {
  const separator = entityId.indexOf(":");
  if (separator === -1) return null;
  const kind = entityId.slice(0, separator);
  const id = entityId.slice(separator + 1);
  if (kind === "node") return { via: "style", id };
  if (kind === "state") return { via: "class", id };
  return null;
}

/** 블록 다이어그램의 칸 id. 줄마다 칸이 여럿이라 Visimer 의 줄 단위 고르기로는 알 수 없어 코드에서 찾는다 */
export function blockIdsOf(code: string): string[] {
  const ids = new Set<string>();
  for (const line of code.split("\n").slice(1)) {
    if (/^\s*(columns|space|classDef|class|style|end)\b/.test(line)) continue;
    for (const match of line.matchAll(/(?:^|\s)([A-Za-z_][\w]*)\s*(?=[[({<"]|:\d|\s|$)/g)) {
      const id = match[1];
      if (id !== undefined && !/^(block|space|columns|end)$/.test(id)) ids.add(id);
    }
  }
  return [...ids];
}

/** 그림에서 누른 블록 칸(g.node 의 id 는 "<그림 id>-<칸 id>")의 칸 id */
export function blockIdOfNode(nodeElementId: string, code: string): string | null {
  const candidates = blockIdsOf(code).filter((id) => nodeElementId.endsWith(`-${id}`));
  return candidates.sort((a, b) => b.length - a.length)[0] ?? null;
}
