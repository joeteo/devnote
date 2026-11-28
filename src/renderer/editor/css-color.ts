const RGB_PATTERN = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i;

/** 브라우저가 rgb() 로 바꾼 색을 팔레트 표기(#rrggbb)로 되돌린다. 다른 값은 그대로 둔다. */
export function rgbToHex(value: string): string {
  const match = RGB_PATTERN.exec(value.trim());
  if (match === null) return value;
  return `#${match.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`;
}
