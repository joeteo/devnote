import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * 첫 실행 화면을 보려고 빈 프로필로 개발 실행을 띄운다(npm run dev:first).
 * 평소 쓰는 프로필과 Vault 설정은 건드리지 않는다. 프로필은 실행할 때마다 새로 만든다.
 */
const profile = mkdtempSync(join(tmpdir(), "devnote-first-"));
const child = spawn("npx electron-vite dev", { stdio: "inherit", shell: true, env: { ...process.env, DEVNOTE_USER_DATA: profile } });
child.on("exit", (code) => process.exit(code ?? 0));
