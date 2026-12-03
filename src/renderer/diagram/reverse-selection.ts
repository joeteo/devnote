import type { MermaidWysiwygEditor } from "@visimer/core";

/**
 * Visimer 는 선·전이의 id 에 출발→도착을 넣는다. 방향을 뒤집으면 id 가 바뀌어 고른 것이 풀린다.
 * 뒤집은 뒤 같은 줄(같은 칸)의 것을 다시 골라, 이어서 다른 것을 바꿀 수 있게 한다.
 */

/** 출발→도착이 있는 것. 같은 줄·같은 칸이면 뒤집기 전과 같은 것이다 */
interface Link {
  readonly entityId: string;
  readonly lineIndex: number;
  readonly segIndex?: number;
}

interface LinkLists {
  readonly flowchart?: { readonly edges: readonly Link[] } | null;
  readonly state?: { readonly transitions: readonly Link[] } | null;
  readonly sequence?: { readonly events: readonly Link[] } | null;
}

const REVERSE_TITLES = ["Reverse direction", "방향 뒤집기"];

function linksOf(editor: MermaidWysiwygEditor): Link[] {
  const result = editor.result as unknown as LinkLists;
  return [...(result.flowchart?.edges ?? []), ...(result.state?.transitions ?? []), ...(result.sequence?.events ?? [])];
}

/** 캔버스의 [방향 뒤집기]를 지켜본다. 멈추는 함수를 돌려준다 */
export function keepSelectionOnReverse(canvas: HTMLElement, editor: MermaidWysiwygEditor): () => void {
  const onClick = (event: MouseEvent): void => {
    const button = event.target instanceof Element ? event.target.closest("[title]") : null;
    if (button === null || !REVERSE_TITLES.includes(button.getAttribute("title") ?? "")) return;
    const picked = linksOf(editor).filter((link) => editor.selection.includes(link.entityId));
    if (picked.length === 0) return;
    // 캡처 단계에서 고른 것을 적어 두고, Visimer 가 뒤집은 다음에 다시 고른다
    setTimeout(() => {
      const links = linksOf(editor);
      const next = picked.flatMap((old) => links.filter((link) => link.lineIndex === old.lineIndex && link.segIndex === old.segIndex).map((link) => link.entityId));
      if (next.length > 0) editor.setSelection(next, "canvas");
    });
  };
  canvas.addEventListener("click", onClick, true);
  return () => canvas.removeEventListener("click", onClick, true);
}
