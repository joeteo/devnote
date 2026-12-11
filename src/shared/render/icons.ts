import { Check, ChevronRight, Copy, Flag, Info, Lightbulb, OctagonAlert, ScrollText, TriangleAlert, type IconNode } from "lucide";
import type { CALLOUT_KINDS } from "../schema/index.js";
import { renderText } from "./messages/index.js";

/**
 * 내보낸 HTML 에 넣는 아이콘. 편집기(lucide-react)와 같은 lucide 아이콘을 SVG 글자로 만든다.
 */

export type CalloutKind = (typeof CALLOUT_KINDS)[number];

/** 콜아웃 종류의 화면 이름(편집기와 내보낸 문서가 같이 쓴다). 저장 값은 영어 */
export function calloutName(kind: CalloutKind): string {
  const text = renderText();
  switch (kind) {
    case "info":
      return text.calloutInfo;
    case "summary":
      return text.calloutSummary;
    case "tip":
      return text.calloutTip;
    case "important":
      return text.calloutImportant;
    case "warn":
      return text.calloutWarn;
    case "danger":
      return text.calloutDanger;
  }
}

const CALLOUT_ICONS: Readonly<Record<CalloutKind, IconNode>> = {
  info: Info,
  summary: ScrollText,
  tip: Lightbulb,
  important: Flag,
  warn: TriangleAlert,
  danger: OctagonAlert,
};

export const COPY_ICON = Copy;
export const CHECK_ICON = Check;
/** 접기 글의 펼침 단추. 펼치면 CSS 가 90° 돌린다 */
export const DETAILS_TOGGLE_ICON = ChevronRight;

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function iconSvg(node: IconNode, size: number, strokeWidth = 2): string {
  const children = node
    .map(([tag, attributes]) => `<${tag} ${Object.entries(attributes).map(([name, value]) => `${name}="${escapeAttribute(String(value))}"`).join(" ")}/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</svg>`;
}

export function calloutIconSvg(kind: CalloutKind): string {
  return iconSvg(CALLOUT_ICONS[kind], 16);
}
