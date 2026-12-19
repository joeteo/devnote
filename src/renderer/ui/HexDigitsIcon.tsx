import type { ReactElement } from "react";

/** 16진수 자리 줄이기·늘리기 그림. 소수 자리 그림(Lucide decimals-arrow)과 같은 짜임에 숫자 대신 F·0F */
export function HexDigitsIcon({ more }: { readonly more: boolean }): ReactElement {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <text x={more ? 2.5 : 7.5} y="12" fill="currentColor" strokeWidth="0.8" fontSize="12" fontWeight="700" style={{ fontFamily: "var(--font-code)" }}>
        {more ? "0F" : "F"}
      </text>
      {more ? <path d="M4 18h10m-3-3 3 3-3 3" /> : <path d="M20 18H10m3 3-3-3 3-3" />}
    </svg>
  );
}
