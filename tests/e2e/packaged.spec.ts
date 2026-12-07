import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { TEST_APP_SWITCHES, closeApp, fitTestWindow, prepareProfile } from "./app.js";

/**
 * 설치판(electron-builder 가 만든 앱)이 도는지 본다. 개발 실행과 달리 설치판은 골라 넣은 패키지 파일만 가진다.
 * DEVNOTE_PACKAGED_APP 에 실행 파일 경로를 줄 때만 돈다(npm run test:packaged, 릴리스 빌드).
 */
const executable = process.env["DEVNOTE_PACKAGED_APP"];
test.skip(executable === undefined, "설치판 경로(DEVNOTE_PACKAGED_APP)가 없다");

function cleanEnv(): Record<string, string> {
  const dropped = new Set(["ELECTRON_RENDERER_URL", "DEVNOTE_VAULT", "ELECTRON_RUN_AS_NODE"]);
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => !dropped.has(entry[0]) && entry[1] !== undefined));
}

/** MCP 서버를 앱 실행 파일의 Node 모드로 띄워 요청을 보내고 답을 모은다 */
async function callMcp(app: string, script: string, vault: string, requests: readonly object[]): Promise<string> {
  const child = spawn(app, [script, "--vault", vault], { env: { ...cleanEnv(), ELECTRON_RUN_AS_NODE: "1" } });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  for (const request of requests) child.stdin.write(`${JSON.stringify(request)}\n`);
  const last = (requests[requests.length - 1] as { id?: number }).id;
  await expect.poll(() => output.includes(`"id":${last}`), { timeout: 60_000 }).toBe(true);
  child.kill();
  return output;
}

test("설치판: 첫 화면에서 Vault 를 만들고, 라이선스 고지가 있고, MCP 서버가 Node 모드로 돈다", async () => {
  const app = executable ?? "";
  const home = await mkdtemp(join(tmpdir(), "devnote-packaged-"));
  try {
    await prepareProfile(join(home, "profile"));
    const launched = await electron.launch({ executablePath: app, args: [...TEST_APP_SWITCHES], env: { ...cleanEnv(), DEVNOTE_USER_DATA: join(home, "profile") } });
    const page = await launched.firstWindow();
    await fitTestWindow(launched);
    await expect(page.getByRole("heading", { name: "DevNote" })).toBeVisible({ timeout: 30_000 });
    expect(await launched.evaluate(({ app: electronApp }) => electronApp.isPackaged)).toBe(true);

    const vault = join(home, "vault");
    await launched.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [picked] })) as typeof dialog.showOpenDialog;
    }, vault);
    await page.getByRole("button", { name: "위치 바꾸기…" }).click();
    await page.getByRole("button", { name: "만들기" }).click();
    await expect(page.locator(".tree-panel")).toBeVisible();
    expect(existsSync(join(vault, "vault.json"))).toBe(true);
    // 샘플 노트가 설치판의 resources 에서 복사됐다
    expect(existsSync(join(vault, "notes", "시작하기", "DevNote-둘러보기.html"))).toBe(true);
    await expect(page.locator(".tree-row").filter({ hasText: "시작하기" })).toHaveCount(1);
    expect(await page.evaluate(async () => (await window.devnote.app.licenses())?.thirdParty.entries.length ?? 0)).toBeGreaterThan(100);
    await closeApp(launched);

    // 설치판의 app.asar 안 mcp.js. 다이어그램 검사(mermaid)까지 지난다
    const resources = process.platform === "darwin" ? join(app, "..", "..", "Resources") : join(app, "..", "resources");
    const output = await callMcp(app, join(resources, "app.asar", "out", "main", "mcp.js"), vault, [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "create_note",
          arguments: { folder: "", title: "MCP 노트", body: '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A--&gt;B</code></pre><figcaption>그림</figcaption></figure>' },
        },
      },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "check_notes", arguments: {} } },
    ]);
    expect(output).toContain("MCP 노트");
    expect(output).toContain("No unreadable notes.");
    expect(output).not.toContain('"isError":true');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
