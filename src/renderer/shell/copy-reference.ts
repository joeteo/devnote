import { shellText } from "./messages/index.js";
import { reportError, reportNotice } from "./notice-store.js";

/** 알림에 보일 만큼. 넘으면 가운데를 줄인다(앞은 이름, 끝은 ID·마지막 폴더라 둘 다 남긴다) */
const NOTICE_MAX = 48;

function shortened(text: string): string {
  if (text.length <= NOTICE_MAX) return text;
  const tail = Math.floor((NOTICE_MAX - 1) / 2);
  return `${text.slice(0, NOTICE_MAX - 1 - tail)}…${text.slice(text.length - tail)}`;
}

/**
 * AI 에게 "이것" 을 가리킬 글을 복사한다(설계서 11.1절).
 * 노트·그림·다이어그램은 사람이 알아보게 이름을 붙인 "이름 (ID)", 폴더는 "경로 (DevNote 폴더)" 다. 알림에 복사한 글을 보인다.
 */
export function copyReference(reference: string): void {
  const text = shellText();
  void navigator.clipboard
    .writeText(reference)
    .then(() => reportNotice({ level: "info", text: text.copiedText(shortened(reference)) }))
    .catch((cause: unknown) => reportError(text.couldNotCopy, cause));
}

/** 참조 글과 함께 링크(HTML)를 복사한다. 노트에 붙이면 링크 글자, 다른 곳에 붙이면 참조 글이다 */
export function copyLinkReference(reference: string, href: string, linkText: string): void {
  const text = shellText();
  const anchor = document.createElement("a");
  anchor.setAttribute("href", href);
  anchor.textContent = linkText;
  const item = new ClipboardItem({
    "text/plain": new Blob([reference], { type: "text/plain" }),
    "text/html": new Blob([anchor.outerHTML], { type: "text/html" }),
  });
  void navigator.clipboard
    .write([item])
    .then(() => reportNotice({ level: "info", text: text.copiedText(shortened(reference)) }))
    .catch((cause: unknown) => reportError(text.couldNotCopy, cause));
}

/** "UART 초기화 (n_3fa91c0d2e47)". 이름이 없으면 ID 만 */
export function labeledId(name: string, id: string): string {
  const label = name.replace(/\s+/g, " ").trim();
  return label === "" ? id : `${label} (${id})`;
}
