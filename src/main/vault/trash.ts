import { mkdir, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { renameWithRetry } from "./fs-retry.js";
import type { VaultLayout } from "./layout.js";
import { toLongPath } from "./path-guard.js";

/**
 * 파일이나 폴더를 휴지통의 시각 폴더로 옮긴다. 바로 지우지 않는다.
 * 같은 시각에 같은 이름이 겹치면 번호를 붙인다. 옮긴 뒤의 절대 경로를 돌려준다.
 */
export async function moveToTrash(
  layout: VaultLayout,
  absolutePath: string,
  now: string,
): Promise<string> {
  const directory = join(layout.trash, now.replace(/[:.]/g, "-"));
  await mkdir(toLongPath(directory), { recursive: true });

  const taken = new Set((await readdir(toLongPath(directory))).map((name) => name.toLowerCase()));
  const name = basename(absolutePath);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";

  let candidate = name;
  let suffix = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${stem}-${suffix}${extension}`;
    suffix += 1;
  }

  const target = join(directory, candidate);
  await renameWithRetry(absolutePath, target);
  return target;
}
