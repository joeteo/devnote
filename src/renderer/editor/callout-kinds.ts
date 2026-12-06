import type { LucideIcon } from "lucide-react";
import { Flag, Info, Lightbulb, OctagonAlert, ScrollText, TriangleAlert } from "lucide-react";
import { CALLOUT_KINDS } from "@shared/schema/index.js";
import { calloutName as sharedCalloutName } from "@shared/render/icons.js";

export type CalloutKind = (typeof CALLOUT_KINDS)[number];

export interface CalloutStyle {
  readonly kind: CalloutKind;
  readonly icon: LucideIcon;
}

/** 콜아웃 종류. 가벼운 것부터 무거운 것 순. 저장 값은 영어, 화면 이름은 calloutName. 색은 theme.css 가 정한다. */
export const CALLOUT_STYLES: readonly CalloutStyle[] = [
  { kind: "info", icon: Info },
  { kind: "summary", icon: ScrollText },
  { kind: "tip", icon: Lightbulb },
  { kind: "important", icon: Flag },
  { kind: "warn", icon: TriangleAlert },
  { kind: "danger", icon: OctagonAlert },
];

/** 화면 이름. 내보낸 HTML 과 같은 이름을 쓴다 */
export function calloutName(kind: CalloutKind): string {
  return sharedCalloutName(kind);
}

export const DEFAULT_CALLOUT_KIND: CalloutKind = "info";

export function isCalloutKind(value: unknown): value is CalloutKind {
  return typeof value === "string" && (CALLOUT_KINDS as readonly string[]).includes(value);
}

export function calloutStyleOf(kind: unknown): CalloutStyle {
  return CALLOUT_STYLES.find((style) => style.kind === kind) ?? (CALLOUT_STYLES[0] as CalloutStyle);
}
