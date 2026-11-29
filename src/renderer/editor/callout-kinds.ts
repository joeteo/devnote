import type { LucideIcon } from "lucide-react";
import { Flag, Info, Lightbulb, OctagonAlert, ScrollText, TriangleAlert } from "lucide-react";
import { CALLOUT_KINDS } from "@shared/schema/index.js";
import { CALLOUT_NAMES } from "@shared/render/icons.js";

export type CalloutKind = (typeof CALLOUT_KINDS)[number];

export interface CalloutStyle {
  readonly kind: CalloutKind;
  readonly name: string;
  readonly icon: LucideIcon;
}

/** 콜아웃 종류. 가벼운 것부터 무거운 것 순. 저장 값은 영어, 화면 이름은 한국어. 색은 theme.css 가 정한다. */
export const CALLOUT_STYLES: readonly CalloutStyle[] = [
  { kind: "info", name: CALLOUT_NAMES.info, icon: Info },
  { kind: "summary", name: CALLOUT_NAMES.summary, icon: ScrollText },
  { kind: "tip", name: CALLOUT_NAMES.tip, icon: Lightbulb },
  { kind: "important", name: CALLOUT_NAMES.important, icon: Flag },
  { kind: "warn", name: CALLOUT_NAMES.warn, icon: TriangleAlert },
  { kind: "danger", name: CALLOUT_NAMES.danger, icon: OctagonAlert },
];

export const DEFAULT_CALLOUT_KIND: CalloutKind = "info";

export function isCalloutKind(value: unknown): value is CalloutKind {
  return typeof value === "string" && (CALLOUT_KINDS as readonly string[]).includes(value);
}

export function calloutStyleOf(kind: unknown): CalloutStyle {
  return CALLOUT_STYLES.find((style) => style.kind === kind) ?? (CALLOUT_STYLES[0] as CalloutStyle);
}
