import { cp } from "node:fs/promises";
import { join } from "node:path";
import { app } from "electron";

/**
 * 첫 실행 샘플 노트(설계서 "첫 실행 샘플 노트"). 새 Vault 를 만들 때 노트·그림을 복사해 둔다.
 * 내용은 scripts/sample-vault 가 실제 앱으로 만든 것이다(npm run sample-vault)
 */
function sampleVaultSource(): string {
  return app.isPackaged ? join(process.resourcesPath, "sample-vault") : join(app.getAppPath(), "resources", "sample-vault");
}

/** 새로 만들 Vault 폴더에 샘플을 넣는다. 같은 이름의 파일이 이미 있으면 그대로 둔다 */
export async function addSampleNotes(folder: string): Promise<void> {
  await cp(sampleVaultSource(), folder, { recursive: true, force: false, errorOnExist: false });
}
