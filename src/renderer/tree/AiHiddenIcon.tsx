import { EyeOff } from "lucide-react";
import { useId } from "react";

const SIZE = 14;
const STROKE_WIDTH = 1.8;

/** AI 에게 숨김: 빗금 친 눈과, 오른쪽 아래 구석의 작은 AI */
export function AiHiddenIcon() {
  const maskId = useId();
  return (
    <svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={STROKE_WIDTH} strokeLinecap="round" strokeLinejoin="round" overflow="visible" aria-hidden>
      {/* 글자 자리만큼 눈을 비운다 */}
      <mask id={maskId} maskUnits="userSpaceOnUse" x="-3" y="-3" width="30" height="30">
        <rect x="-3" y="-3" width="30" height="30" fill="#fff" stroke="none" />
        <rect x="10.8" y="13" width="14" height="12" fill="#000" stroke="none" />
      </mask>
      <g mask={`url(#${maskId})`}>
        <g transform="translate(-1 -2) scale(.95)">
          <EyeOff size={24} strokeWidth={STROKE_WIDTH} />
        </g>
      </g>
      <path d="M12 23 15.2 14.8 18.4 23M13.2 20.4h4M22 14.8V23" />
    </svg>
  );
}
