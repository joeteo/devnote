/** 파일시스템에서 쓸 수 없는 문자. 한글은 그대로 둔다. */
const FORBIDDEN_CHARACTERS = /[/\\:*?"<>|]/g;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;
const WHITESPACE_RUN = /\s+/g;
const HYPHEN_RUN = /-{2,}/g;
const EDGE_NOISE = /^[.\-\s]+|[.\-\s]+$/g;

const WINDOWS_RESERVED_NAMES = new Set([
  "con", "prn", "aux", "nul",
  "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9",
  "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
]);

const MAX_SEGMENT_LENGTH = 80;
const FALLBACK_SEGMENT = "untitled";

/**
 * 표시명을 폴더·파일명으로 쓸 수 있는 형태로 바꾼다.
 * 멱등이다. 같은 입력을 두 번 넣어도 결과가 변하지 않는다.
 */
export function toSafeSegment(displayName: string): string {
  let segment = displayName
    .replace(CONTROL_CHARACTERS, "")
    .replace(FORBIDDEN_CHARACTERS, "-")
    .replace(WHITESPACE_RUN, "-")
    .replace(HYPHEN_RUN, "-")
    .replace(EDGE_NOISE, "");

  if (MAX_SEGMENT_LENGTH < segment.length) {
    segment = segment.slice(0, MAX_SEGMENT_LENGTH).replace(EDGE_NOISE, "");
  }
  if ("" === segment) return FALLBACK_SEGMENT;
  if (WINDOWS_RESERVED_NAMES.has(segment.toLowerCase())) return `_${segment}`;
  return segment;
}

/** 카테고리 경로를 세그먼트 배열로 쪼갠다. 빈 세그먼트는 버린다. */
export function splitCategoryPath(path: string): readonly string[] {
  return path.split("/").filter((segment) => "" !== segment);
}

/** 폴더 from 의 경로가 to 로 바뀐 뒤의 path. from 자신이나 그 아래가 아니면 그대로 */
export function rebaseCategoryPath(path: string, from: string, to: string): string {
  return path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
}

export function joinCategoryPath(segments: readonly string[]): string {
  return segments.join("/");
}

/** 표시명 배열을 안전한 카테고리 경로로 바꾼다. */
export function toSafeCategoryPath(displayNames: readonly string[]): string {
  return joinCategoryPath(displayNames.map(toSafeSegment));
}

/** 경로가 Vault 밖을 가리키지 않는지 확인한다. */
export function isContainedPath(path: string): boolean {
  const segments = splitCategoryPath(path);
  if (0 === segments.length) return true;
  return segments.every((segment) => ".." !== segment && "." !== segment);
}

/** Vault 안에서 노트를 담는 폴더. */
export const NOTES_FOLDER = "notes";

/** 노트 파일에서 본 합성 이미지의 상대 경로. notes/ 와 카테고리 깊이만큼 올라간 뒤 assets/ 로 내려간다. */
export function imageSourceOf(categoryPath: string, imageId: string): string {
  const up = "../".repeat(1 + splitCategoryPath(categoryPath).length);
  return `${up}assets/${imageId}/composite.png`;
}

/** Vault 루트 기준 노트 경로. 외부 변경 알림의 path 와 같은 형식이다. */
export function noteVaultPath(categoryPath: string, fileName: string): string {
  return [NOTES_FOLDER, ...splitCategoryPath(categoryPath), fileName].join("/");
}
