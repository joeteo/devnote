import { reportError, reportNotice } from "./notice-store.js";

/**
 * AI 에게 "이것" 을 가리킬 글을 복사한다(설계서 11.1절).
 * 노트·그림·다이어그램은 사람이 알아보게 이름을 붙인 "이름 (ID)", 폴더는 경로다.
 */
export function copyReference(text: string, kind: "ID" | "경로"): void {
  void navigator.clipboard
    .writeText(text)
    .then(() => reportNotice({ level: "info", text: `${kind}를 복사했습니다. AI에게 붙여 넣어 가리킬 수 있습니다.` }))
    .catch((cause: unknown) => reportError("복사하지 못했습니다", cause));
}

/** "UART 초기화 (n_3fa91c0d2e47)". 이름이 없으면 ID 만 */
export function labeledId(name: string, id: string): string {
  const label = name.replace(/\s+/g, " ").trim();
  return label === "" ? id : `${label} (${id})`;
}
