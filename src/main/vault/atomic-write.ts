import { writeFile } from "node:fs/promises";
import { renameWithRetry } from "./fs-retry.js";
import { toLongPath } from "./path-guard.js";

/** 쓰는 중인 임시 파일의 끝 이름. 워처가 알리지 않는다 */
export const TEMPORARY_SUFFIX = ".tmp";

/** 임시 파일에 다 쓰고 바꿔 끼운다. 쓰다가 꺼져도 옛 파일이 남고, 읽는 쪽이 쓰다 만 파일을 보지 않는다 */
export async function writeAtomically(path: string, content: string | Uint8Array): Promise<void> {
  const temporary = `${path}${TEMPORARY_SUFFIX}`;
  await writeFile(toLongPath(temporary), content);
  await renameWithRetry(temporary, path);
}
