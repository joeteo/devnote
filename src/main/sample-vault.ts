import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app } from "electron";
import { activeLocale } from "@shared/i18n/index.js";

/**
 * 첫 실행 샘플 노트(설계서 "첫 실행 샘플 노트"). 새 Vault 를 만들 때 그때 화면 언어의 노트·그림을 복사해 둔다.
 * 내용은 scripts/sample-vault 가 실제 앱으로 만든 것이다(npm run sample-vault).
 * 설치판에서는 app.asar 안에 있다. 한글 파일 이름을 앱 묶음에 낱개로 두면 macOS dmg 가 이름의 유니코드 형태를 바꿔
 * 서명이 깨진다("손상되었기 때문에 열 수 없습니다")
 */
function sampleVaultSource(): string {
  return join(app.getAppPath(), "resources", "sample-vault", activeLocale());
}

/** 새로 만들 Vault 폴더에 샘플을 넣는다. 같은 이름의 파일이 이미 있으면 그대로 둔다 */
export async function addSampleNotes(folder: string): Promise<void> {
  await copyTree(sampleVaultSource(), folder);
}

/** asar 안에서도 되는 읽기·쓰기로만 복사한다(fs.cp 는 asar 를 읽지 못한다) */
async function copyTree(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      await copyTree(source, target);
      continue;
    }
    try {
      await writeFile(target, await readFile(source), { flag: "wx" });
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
    }
  }
}
