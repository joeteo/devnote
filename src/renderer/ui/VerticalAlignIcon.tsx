import type { ReactElement } from "react";

/** 세로 맞춤 그림: 가로 막대와 그 막대로 가는 화살표(PowerPoint·구글 문서 처럼) */
export function VerticalAlignIcon({ at }: { readonly at: "top" | "middle" | "bottom" }): ReactElement {
  const bar = at === "top" ? 2.5 : at === "bottom" ? 13.5 : 8;
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="2.5" y1={bar} x2="13.5" y2={bar} />
      {at === "top" && <path d="M8 13V5.5M5.5 8 8 5.5 10.5 8" />}
      {at === "bottom" && <path d="M8 3v7.5M5.5 8 8 10.5 10.5 8" />}
      {at === "middle" && <path d="M8 1.5v4M6 3.8 8 5.8 10 3.8M8 14.5v-4M6 12.2 8 10.2 10 12.2" />}
    </svg>
  );
}
