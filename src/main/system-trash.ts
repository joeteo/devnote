import { mkdir, rename } from "node:fs/promises";
import { basename, join } from "node:path";
import { shell } from "electron";

/**
 * 지운 것은 OS 휴지통으로 보낸다(Windows·macOS·Linux 모두 shell.trashItem).
 * E2E 는 DEVNOTE_TRASH 폴더로 옮겨 실제 휴지통을 채우지 않는다.
 */
export async function trashItem(absolutePath: string): Promise<void> {
  const testTrash = process.env["DEVNOTE_TRASH"];
  if (testTrash === undefined) return shell.trashItem(absolutePath);
  await mkdir(testTrash, { recursive: true });
  await rename(absolutePath, join(testTrash, `${Date.now()}-${basename(absolutePath)}`));
}
