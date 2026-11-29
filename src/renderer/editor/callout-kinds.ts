import type { LucideIcon } from "lucide-react";
import { Info, Lightbulb, OctagonAlert, TriangleAlert } from "lucide-react";
import { CALLOUT_KINDS } from "@shared/schema/index.js";

export type CalloutKind = (typeof CALLOUT_KINDS)[number];

export interface CalloutStyle {
  readonly kind: CalloutKind;
  readonly name: string;
  readonly icon: LucideIcon;
}

/** 콜아웃 종류. 저장 값은 영어, 화면 이름은 한국어. 색은 theme.css 가 정한다. */
export const CALLOUT_STYLES: readonly CalloutStyle[] = [
  { kind: "info", name: "정보", icon: Info },
  { kind: "warn", name: "주의", icon: TriangleAlert },
  { kind: "danger", name: "경고", icon: OctagonAlert },
  { kind: "tip", name: "팁", icon: Lightbulb },
];

export const DEFAULT_CALLOUT_KIND: CalloutKind = "info";

export function isCalloutKind(value: unknown): value is CalloutKind {
  return typeof value === "string" && (CALLOUT_KINDS as readonly string[]).includes(value);
}

export function calloutStyleOf(kind: unknown): CalloutStyle {
  return CALLOUT_STYLES.find((style) => style.kind === kind) ?? (CALLOUT_STYLES[0] as CalloutStyle);
}
