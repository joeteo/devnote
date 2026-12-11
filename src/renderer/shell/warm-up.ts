import { DEFAULT_CODE_LANGUAGE } from "@shared/render/code-languages.js";
import { codeHighlighter, loadCodeLanguage } from "@shared/render/code-tokens.js";
import { renderDiagram } from "../diagram/mermaid-render.js";

/** 미리 그려 둘 다이어그램. Mermaid 는 종류마다 그리는 코드를 처음 그릴 때 따로 불러온다 */
const WARM_UP_DIAGRAMS = ["flowchart TD\n  A --> B", "sequenceDiagram\n  A->>B: x"];

/**
 * 앱이 뜬 뒤 한가할 때 처음 쓸 때 느린 그리기 부품(Mermaid·Shiki)을 불러 둔다(설계서 9.5절).
 * 다이어그램이 든 노트를 처음 열 때 몇 초씩 기다리지 않게 한다. 돌려준 함수로 취소한다
 */
export function warmUpRenderers(): () => void {
  const handle = requestIdleCallback(
    () => {
      for (const source of WARM_UP_DIAGRAMS) void renderDiagram(source);
      void loadCodeLanguage(DEFAULT_CODE_LANGUAGE).then(codeHighlighter);
    },
    { timeout: 3000 },
  );
  return () => cancelIdleCallback(handle);
}
