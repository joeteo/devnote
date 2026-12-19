import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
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
  await expect.poll(() => output.includes(`"id":${last}`), { timeout: 150_000 }).toBe(true);
  child.kill();
  return output;
}

test("설치판: 첫 화면에서 Vault 를 만들고, 라이선스 고지가 있고, MCP 서버가 Node 모드로 돌며 노트를 읽고 표시를 그리고 HTML·PDF 로 내보낸다", async () => {
  // 내보내기는 숨은 창을 띄워 그리고 PDF 는 두 번 찍는다
  test.setTimeout(180_000);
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
    // 샘플 노트 ID 는 샘플을 다시 만들 때마다 바뀐다. 만든 Vault 의 파일에서 읽는다
    const sampleNote = await readFile(join(vault, "notes", "시작하기", "DevNote-둘러보기.html"), "utf8");
    const sampleNoteId = /data-id="(n_[0-9a-f]+)"/.exec(sampleNote)?.[1];
    expect(sampleNoteId).toBeDefined();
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
      // 샘플 노트(다이어그램·코드·수식·이미지)를 내보내 내보내기 부품(글꼴 줄이기·코드 색칠·수식·PDF 목차)이 설치판에 다 있는지 본다
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "export_notes", arguments: { targets: ["시작하기"], format: "html", output_path: join(home, "내보내기.html") } } },
      { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "export_notes", arguments: { targets: ["시작하기"], format: "pdf", output_path: join(home, "내보내기.pdf") } } },
      // 노트 읽기(HTML 해석)와 표시 그리기(앱을 숨은 창으로 하나 더 띄운다)
      { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "read_note", arguments: { id: sampleNoteId } } },
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: {
          name: "create_note",
          arguments: { folder: "", title: "표시 노트", body: `<figure data-src="${join(process.cwd(), "resources", "icon.png")}" data-marks='[{"type":"rect","x":10,"y":10,"w":60,"h":40}]'><figcaption>아이콘</figcaption></figure>` },
        },
      },
    ]);
    expect(output).toContain("MCP 노트");
    expect(output).toContain("No unreadable notes.");
    expect(output).toContain("marks drawn");
    expect(output).not.toContain('"isError":true');
    expect(await readFile(join(home, "내보내기.html"), "utf8")).toContain("<svg");
    expect((await readFile(join(home, "내보내기.pdf"))).subarray(0, 5).toString("latin1")).toBe("%PDF-");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
