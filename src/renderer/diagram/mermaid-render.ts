import type { Mermaid } from "mermaid";
import { MERMAID_CONFIG } from "./diagram-theme.js";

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

/** Mermaid 가 알린 오류의 첫 줄 */
function errorLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n").find((line) => line.trim() !== "")?.trim() ?? "알 수 없는 오류";
}

async function draw(source: string): Promise<DiagramRender> {
  const mermaid = await loadMermaid();
  // 편집 화면(Visimer)도 같은 Mermaid 를 쓰므로 그릴 때마다 앱 설정으로 되돌린다
  mermaid.initialize(MERMAID_CONFIG as unknown as Parameters<Mermaid["initialize"]>[0]);
  const id = `devnote-diagram-${(renderCount += 1)}`;
  try {
    await mermaid.parse(source);
    const { svg } = await mermaid.render(id, source);
    return { ok: true, svg };
  } catch (error) {
    return { ok: false, error: errorLine(error) };
  } finally {
    // 그리다 실패하면 Mermaid 가 임시 요소를 문서에 남긴다
    document.getElementById(id)?.remove();
    document.getElementById(`d${id}`)?.remove();
  }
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
