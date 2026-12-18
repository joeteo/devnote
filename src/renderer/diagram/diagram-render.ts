import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import { renderWaveDrom } from "@shared/diagram/wavedrom-render.js";
import { DIAGRAM_FONT } from "./diagram-theme.js";
import { renderMermaid } from "./mermaid-render.js";

/** 다이어그램 코드 → SVG. 엔진(설계서 4.4절)에 따라 Mermaid 나 WaveDrom 으로 그린다 */

export type DiagramRender = { readonly ok: true; readonly svg: string } | { readonly ok: false; readonly error: string };

let waveDromCount = 0;

/** WaveDrom 그림. 그림마다 id 앞머리를 달리한다. fieldHits 는 편집 화면의 레지스터 필드 고르기용 */
export function drawWaveDrom(source: string, fieldHits = false): DiagramRender {
  waveDromCount += 1;
  return renderWaveDrom(source, { idPrefix: `wavedrom-${waveDromCount}-`, fontFamily: DIAGRAM_FONT, fieldHits });
}

export function renderDiagram(source: string): Promise<DiagramRender> {
  return diagramEngineOf(source) === "wavedrom" ? Promise.resolve(drawWaveDrom(source)) : renderMermaid(source);
}
