import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { renderDiagram } from "../diagram/mermaid-render.js";

/**
 * 내보낼 노트의 다이어그램을 미리 그린다(코드 → SVG). 내보내기 문서는 main 이 조립하는데
 * Mermaid 는 화면(DOM)에서만 그리므로 여기서 그려 넘긴다. 그리지 못한 것은 빼서 코드블록으로 나가게 둔다.
 */
export async function diagramSvgsOf(notes: readonly TreeNoteNode[]): Promise<Record<string, string>> {
  const files = await Promise.all(notes.map((note) => window.devnote.vault.readNote(note.categoryPath, note.fileName)));
  const sources = new Set<string>();
  for (const file of files) {
    const document = new DOMParser().parseFromString(file, "text/html");
    for (const code of Array.from(document.querySelectorAll("figure[data-diagram] > pre > code"))) sources.add(code.textContent ?? "");
  }
  const svgs: Record<string, string> = {};
  for (const source of sources) {
    const result = await renderDiagram(source);
    if (result.ok) svgs[source] = result.svg;
  }
  return svgs;
}
