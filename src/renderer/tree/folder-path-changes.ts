import { rebaseCategoryPath } from "@shared/vault-model/paths.js";

/**
 * 이름을 바꿔 경로가 달라진 폴더의 기록. 되돌리기처럼 옛 경로를 들고 있는 쪽이 지금 경로를 찾는 데 쓴다.
 * 이름을 되돌린 것도 차례로 쌓이므로 순서대로 따라가면 원래 경로가 나온다
 */
const changes: { readonly from: string; readonly to: string }[] = [];

export function recordFolderPathChange(from: string, to: string): void {
  if (from !== to) changes.push({ from, to });
}

/** 지금부터 바뀌는 폴더 경로를 따라간다. 돌려준 함수에 지금 경로를 넣으면 부른 때의 경로가 나온다 */
export function followFolderPaths(): (path: string) => string {
  const since = changes.length;
  return (path) => changes.slice(since).reduce((current, change) => rebaseCategoryPath(current, change.from, change.to), path);
}
