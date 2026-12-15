import { useLayoutEffect, type RefObject } from "react";

/** 입력칸이 이만큼 길어진 뒤에는 스크롤한다 */
const MAX_LINES = 10;

/** 입력칸을 쓴 줄만큼 늘인다(MAX_LINES 까지). 입력칸은 rows={1} 로 둔다 */
export function useGrowingInput(inputRef: RefObject<HTMLTextAreaElement | null>, value: string): void {
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input === null) return;
    const style = getComputedStyle(input);
    const border = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
    const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
    const maxHeight = Number.parseFloat(style.lineHeight) * MAX_LINES + padding + border;
    // 재는 동안 스크롤바가 생기면 글 폭이 줄어 줄 수가 늘어난다
    input.style.overflowY = "hidden";
    input.style.height = "auto";
    const height = input.scrollHeight + border;
    input.style.height = `${Math.min(height, maxHeight)}px`;
    input.style.overflowY = height > maxHeight ? "auto" : "hidden";
  }, [inputRef, value]);
}
