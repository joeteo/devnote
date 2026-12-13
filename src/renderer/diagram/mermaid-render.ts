import type { Mermaid } from "mermaid";
import { MERMAID_CONFIG } from "./diagram-theme.js";
import { diagramEditorText } from "./messages/index.js";

/**
 * Mermaid 코드 → SVG. Mermaid 는 처음 그릴 때 불러온다(크다).
 * Mermaid 는 한 번에 하나만 그릴 수 있어 줄을 세운다. 같은 코드는 다시 그리지 않는다.
 */

export type DiagramRender = { readonly ok: true; readonly svg: string } | { readonly ok: false; readonly error: string };

let loading: Promise<Mermaid> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let renderCount = 0;
const CACHE_LIMIT = 60;
const cache = new Map<string, Promise<DiagramRender>>();

export function loadMermaid(): Promise<Mermaid> {
  loading ??= import("mermaid").then((module) => module.default);
  return loading;
}

/**
 * Mermaid 는 svg 를 width="100%" 와 max-width 로 내보낸다. 내용에 맞춰 폭을 정하는 카드 안에서는
 * 폭이 정해지지 않아 기본 300px 로 보인다. 그린 폭(viewBox)을 width 로 적는다. 높이는 viewBox 비율로 따라온다.
 */
function withDrawnSize(svg: string): string {
  const tagEnd = svg.indexOf(">");
  const tag = svg.slice(0, tagEnd);
  const box = /viewBox="([^"]+)"/.exec(tag)?.[1]?.trim().split(/\s+/).map(Number);
  const width = box?.[2];
  if (width === undefined || !(width > 0)) return svg;
  const sized = tag.replace(/\s(?:width|height)="[^"]*"/g, "").replace(/max-width:\s*[\d.]+px;?\s*/, "");
  return `${sized} width="${width}"${svg.slice(tagEnd)}`;
}

/** Mermaid 가 알린 오류의 첫 줄 */
function errorLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n").find((line) => line.trim() !== "")?.trim() ?? diagramEditorText().unknownError;
}

/** Mermaid 가 그리는 동안 쓰는 임시 자리. 문서 흐름 밖(높이 0)에 두어 그리는 동안 창에 스크롤바가 생겨 화면이 밀리지 않게 한다 */
function drawingArea(): HTMLElement {
  const existing = document.getElementById("devnote-diagram-drawing");
  if (existing !== null) return existing;
  const area = document.createElement("div");
  area.id = "devnote-diagram-drawing";
  area.setAttribute("aria-hidden", "true");
  Object.assign(area.style, { position: "fixed", top: "0", left: "0", width: "100%", height: "0", overflow: "hidden", pointerEvents: "none" });
  document.body.append(area);
  return area;
}

async function draw(source: string): Promise<DiagramRender> {
  const mermaid = await loadMermaid();
  // 편집 화면(Visimer)도 같은 Mermaid 를 쓰므로 그릴 때마다 앱 설정으로 되돌린다
  mermaid.initialize(MERMAID_CONFIG as unknown as Parameters<Mermaid["initialize"]>[0]);
  const id = `devnote-diagram-${(renderCount += 1)}`;
  try {
    await mermaid.parse(source);
    const { svg } = await mermaid.render(id, source, drawingArea());
    return { ok: true, svg: withDrawnSize(svg) };
  } catch (error) {
    return { ok: false, error: errorLine(error) };
  } finally {
    // 그리다 실패하면 Mermaid 가 임시 요소를 문서에 남긴다
    document.getElementById(id)?.remove();
    document.getElementById(`d${id}`)?.remove();
  }
}

/**
 * 편집 화면(Visimer)이 열린 동안 노트 쪽 그리기를 멈춘다. Mermaid 설정은 하나뿐이라 둘이 겹쳐 그리면
 * 한쪽이 다른 쪽 설정으로 그린다(편집 화면의 시퀀스가 아래 참여자 상자 없이 그려지는 등).
 * ready 는 이미 줄 선 그리기가 끝나면 풀린다. resume 으로 다시 그린다.
 */
export function pauseRenders(): { readonly ready: Promise<void>; readonly resume: () => void } {
  let resume: () => void = () => undefined;
  const paused = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const ready = queue.then(() => undefined);
  queue = ready.then(() => paused);
  return { ready, resume };
}

export function renderDiagram(source: string): Promise<DiagramRender> {
  const cached = cache.get(source);
  if (cached !== undefined) return cached;
  const result = queue.then(() => draw(source));
  queue = result.catch(() => undefined);
  cache.set(source, result);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  return result;
}
