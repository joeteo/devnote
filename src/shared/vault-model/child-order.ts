/**
 * 폴더 안 보이는 순서(_category.json 의 order). 이름은 하위 폴더명·노트 파일명이다.
 * 트리의 끌어 놓기와 MCP 의 위치 지정이 같은 규칙을 쓴다.
 */
export type ChildPlacement =
  | { readonly side: "first" | "last" }
  | { readonly side: "before" | "after"; readonly anchor: string };

/** 지금 보이는 순서 visible 에서 placed 를 빼고, 자리에 다시 넣은 새 순서. 기준이 없으면 맨 끝이다 */
export function placeInOrder(visible: readonly string[], placed: readonly string[], placement: ChildPlacement): string[] {
  const placedNames = new Set(placed);
  const rest = visible.filter((name) => !placedNames.has(name));
  let insertAt = rest.length;
  if (placement.side === "first") insertAt = 0;
  else if (placement.side === "before" || placement.side === "after") {
    const anchorAt = rest.indexOf(placement.anchor);
    if (anchorAt >= 0) insertAt = anchorAt + (placement.side === "after" ? 1 : 0);
  }
  rest.splice(insertAt, 0, ...placed);
  return rest;
}
