import { statSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";

/**
 * 다른 프로그램은 파일을 비운 뒤 다시 쓰기도 한다. 그사이에 읽으면 노트가 망가지거나 없어진 것으로 보인다.
 * 노트·폴더 설정 파일은 비어 있을 수 없으므로 비어 있는 파일은 아직 쓰는 중으로 보고 이 시간까지 기다린다.
 * 그보다 오래 비어 있으면 정말 빈 파일이다.
 */
export const WRITE_SETTLE_MS = 2000;
const RETRY_MS = 50;

/** 지금 비어 있는 파일인가. 폴더는 아니다(Windows 는 폴더 크기를 0 으로 준다) */
export function isEmptyFile(path: string): boolean {
  try {
    const info = statSync(path);
    return info.isFile() && info.size === 0;
  } catch {
    return false;
  }
}

async function changedRecently(path: string): Promise<boolean> {
  try {
    return Date.now() - (await stat(path)).mtimeMs < WRITE_SETTLE_MS;
  } catch {
    return false;
  }
}

/** 파일을 읽는다. 방금 비워진 파일이면 다시 쓰일 때까지 기다린다 */
export async function readSettledFile(path: string): Promise<string> {
  const deadline = Date.now() + WRITE_SETTLE_MS;
  for (;;) {
    const content = await readFile(path, "utf8");
    if (content !== "" || Date.now() >= deadline || !(await changedRecently(path))) return content;
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}
