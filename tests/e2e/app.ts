import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Locale } from "../../src/shared/i18n/index.js";
import { _electron as electron, expect, test as base, type ElectronApplication, type Locator, type Page } from "@playwright/test";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

interface AppFixtures {
  /** 화면 언어. 기본은 한국어(기존 시험의 문구). 영어 화면 시험은 test.use({ language: "en" }) */
  readonly language: Locale;
  /** 바깥 변경 알림을 이만큼 늦춘다(ms). 0 이면 앱 기본값. 늦은 알림 시험은 test.use({ watchDelayMs: 3000 }) */
  readonly watchDelayMs: number;
  /**
   * 앱을 띄우기 전에 Vault 폴더에 파일을 미리 둔다. 열 때 하는 일(정리 등) 시험은 test.use({ prepareVault: { run: async (vault) => … } }).
   * 함수를 그대로 넘기면 Playwright 가 고정 장치로 여겨 객체에 담는다
   */
  readonly prepareVault: { readonly run: (vault: string) => Promise<void> } | null;
  /**
   * 프로필 설정 파일에 더하거나 바꿀 항목. undefined 를 주면 그 항목을 뺀다. null 이면 설정 파일 없이 띄운다(처음 설치).
   * 업데이트 뒤 첫 실행 시험은 test.use({ profileSettings: { lastRunVersion: "0.2.2" } })
   */
  readonly profileSettings: Readonly<Record<string, unknown>> | null;
  /** 파일 선택 창이 고른 것으로 칠 파일(Vault 기준 경로). 파일 링크 시험은 test.use({ pickFile: "datasheets/a.pdf" }) */
  readonly pickFile: string | null;
  /** 시험마다 새로 만드는 빈 Vault. */
  readonly vault: string;
  readonly app: ElectronApplication;
  readonly page: Page;
}

/**
 * 앱이 이 시간 안에 끝나지 않으면 멈춘 것으로 본다. 느린 가상 머신에서도 넉넉하게 둔다(보통 0.5초 안에 끝난다).
 * 앱 정리는 시험 시간과 따로 잰다(app 고정 장치의 timeout)
 */
const APP_CLOSE_TIMEOUT_MS = 20_000;
/** app 고정 장치의 정리 시간. 종료를 기다리고, 끝나지 않으면 상태를 모으고 프로세스를 끝낼 만큼 */
const APP_FIXTURE_TIMEOUT_MS = 45_000;

/**
 * 시험 앱의 프로필 폴더를 만들고 화면 언어를 정해 둔다. 시험은 화면 문구로 요소를 찾으므로 OS 언어와 관계없이 같은 언어로 띄운다.
 * 기존 시험은 한국어 문구로 쓰여 있다
 */
export async function prepareProfile(profile: string, language: Locale = "ko", settings: Readonly<Record<string, unknown>> | null = {}): Promise<void> {
  await mkdir(profile, { recursive: true });
  if (settings !== null) await writeFile(join(profile, "settings.json"), JSON.stringify({ ...testProfileSettings(language), ...settings }), "utf8");
}

/** 시험 프로필의 설정. 지난 실행 버전을 지금 버전으로 두어 업데이트 뒤 새 기능 안내가 뜨지 않게 한다 */
export function testProfileSettings(language: Locale = "ko"): { readonly language: Locale; readonly lastRunVersion: string } {
  return { language, lastRunVersion: APP_VERSION };
}

/** 시험하는 앱의 버전(package.json) */
export const APP_VERSION = (JSON.parse(readFileSync(join(PROJECT_ROOT, "package.json"), "utf8")) as { version: string }).version;

export const test = base.extend<AppFixtures>({
  language: ["ko", { option: true }],
  watchDelayMs: [0, { option: true }],
  prepareVault: [null, { option: true }],
  profileSettings: [{}, { option: true }],
  pickFile: [null, { option: true }],
  vault: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), "devnote-e2e-"));
    await use(directory);
    await rm(directory, { recursive: true, force: true });
  },
  app: [async ({ vault, language, watchDelayMs, prepareVault, profileSettings, pickFile }, use, testInfo) => {
    // 개발 서버 주소가 남아 있으면 빌드 결과 대신 그쪽을 연다. 빌드된 화면을 시험한다.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        (entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[1] !== undefined,
      ),
    );
    await prepareProfile(join(vault, ".profile"), language, profileSettings);
    if (prepareVault !== null) await prepareVault.run(vault);
    const app = await electron.launch({
      cwd: PROJECT_ROOT,
      // 화면이 잠기거나 창이 가려져도 그리기를 멈추지 않게 한다.
      args: [".", ...TEST_APP_SWITCHES],
      env: { ...env, DEVNOTE_VAULT: vault, DEVNOTE_USER_DATA: join(vault, ".profile"), DEVNOTE_TRASH: join(vault, ".test-trash"), DEVNOTE_EXPORT_DIR: exportFolder(vault), DEVNOTE_FILE_OPEN_LOG: openedFilesLog(vault), ...(pickFile !== null ? { DEVNOTE_PICK_FILE: join(vault, pickFile) } : {}), ...(watchDelayMs > 0 ? { DEVNOTE_WATCH_DELAY_MS: String(watchDelayMs) } : {}) },
    });
    await use(app);
    // 시험이 이미 실패했으면 편집기가 열린 채 남아 종료 확인이 뜰 수 있다. 그때는 정리만 하고 실패를 덧붙이지 않는다
    if (app.windows().length > 0) await closeApp(app, { reportStuck: testInfo.status === testInfo.expectedStatus });
  }, { timeout: APP_FIXTURE_TIMEOUT_MS }],
  page: async ({ app }, use) => {
    const page = await app.firstWindow();
    await fitTestWindow(app);
    // 앱 화면은 Vault 를 다 열기 전에 뜬다. 트리가 Vault 를 읽고 나야 시험을 시작한다
    await page.locator('.tree-panel[aria-busy="false"]').waitFor();
    await use(page);
  },
});

export { expect } from "@playwright/test";

/** 상단 바 설정 단추로 설정 창(별도 창)을 열고 그 화면을 돌려준다. 이미 열려 있으면 그 창이다 */
export async function openSettings(app: ElectronApplication, page: Page, buttonName = "설정"): Promise<Page> {
  const existing = app.windows().find((window) => window.url().includes("screen=settings"));
  const opened = existing === undefined ? app.waitForEvent("window") : Promise.resolve(existing);
  await page.getByRole("button", { name: buttonName }).click();
  const settings = await opened;
  await settings.locator(".settings-window").waitFor();
  return settings;
}

/** 설정 창에서 Esc 를 눌러 닫히기를 기다린다. 키를 누르는 동안 창이 닫혀 키 떼기를 보낼 곳이 없어지므로 그 실패는 버린다 */
export async function closeSettingsWithEscape(settings: Page): Promise<void> {
  const closed = settings.waitForEvent("close");
  await settings.keyboard.press("Escape").catch(() => undefined);
  await closed;
}

/** 설정 창의 뿌리. 분류·항목을 이 안에서 찾는다 */
export function settingsRoot(settings: Page) {
  return settings.locator(".settings-window");
}


const within = <T>(work: Promise<T>, ms: number): Promise<T | "timeout"> =>
  Promise.race([work, new Promise<"timeout">((done) => setTimeout(() => done("timeout"), ms))]);

/** 끝나지 않는 앱의 지금 상태: 창 수, 떠 있는 대화상자, 상태바 */
async function describeStuckApp(app: ElectronApplication): Promise<string> {
  const windows = await within(app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 2000).catch((error: unknown) => String(error));
  const page = app.windows()[0];
  const screen =
    page === undefined
      ? "창 없음"
      : await within(
          page.evaluate(() => {
            const dialogs = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].map((dialog) => dialog.textContent?.trim() ?? "");
            return `대화상자 [${dialogs.join(" | ")}] 상태바 [${document.querySelector(".status-bar")?.textContent?.trim() ?? ""}]`;
          }),
          2000,
        ).catch((error: unknown) => String(error));
  return `main 이 아는 창 ${String(windows)}개, ${String(screen)}`;
}

/** 앱 프로세스와 그 아래(GPU·화면 프로세스)를 모두 끝낸다. Windows 는 main 만 끝내면 아래 프로세스가 남는다 */
function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // 이미 끝났다
  }
}

/**
 * 앱을 끝낸다. 끝나지 않으면 프로세스를 끝내고(다음 시험을 막지 않게), reportStuck 이면 그때 상태를 담아 실패한다.
 * 통과한 시험 뒤에 앱이 끝나지 않는 것은 앱 문제다(예: 자기 변경을 바깥 변경으로 보고 종료 확인을 띄움)
 */
export async function closeApp(app: ElectronApplication, { reportStuck = true }: { readonly reportStuck?: boolean } = {}): Promise<void> {
  const child = app.process();
  // 끝나지 않을 때 원인을 보도록 끝내는 동안의 표준 오류를 모은다
  let stderr = "";
  const collect = (chunk: Buffer): void => {
    stderr = (stderr + chunk.toString()).slice(-2000);
  };
  child.stderr?.on("data", collect);
  const closed = await within(app.close().catch(() => undefined), APP_CLOSE_TIMEOUT_MS);
  child.stderr?.off("data", collect);
  if (closed !== "timeout") return;
  const state = reportStuck ? await describeStuckApp(app) : "";
  const exited = new Promise((done) => child.once("exit", done));
  killTree(child.pid);
  // 프로세스가 끝나야 Vault·프로필 폴더를 지울 수 있다(Windows 는 열린 파일을 지우지 못한다)
  await within(exited, 5000);
  if (reportStuck) throw new Error(`앱이 ${APP_CLOSE_TIMEOUT_MS / 1000}초 안에 끝나지 않았습니다: ${state}\n끝내는 동안의 표준 오류:\n${stderr}`);
}

/**
 * 시험 앱을 띄울 때 붙이는 Chromium 스위치. 화면이 잠기거나 창이 가려져도 그리기를 멈추지 않고,
 * 화면 배율을 100%로 고정한다(GitHub Actions 가상 머신과 같다. 배율이 다르면 좌표·반올림이 달라진다)
 */
export const TEST_APP_SWITCHES = ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--force-device-scale-factor=1"] as const;

/** 시험 창 크기. GitHub Actions 가상 머신의 화면(1024×768)에 들어가는 크기로, 어느 PC 에서 돌려도 같은 화면에서 시험한다 */
const TEST_WINDOW = { width: 1024, height: 720 } as const;

/** 앱 창을 시험 창 크기로 맞춘다. 앱을 직접 띄우는 시험도 첫 창을 받은 뒤 부른다 */
export async function fitTestWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }, size) => {
    for (const window of BrowserWindow.getAllWindows()) window.setSize(size.width, size.height);
  }, TEST_WINDOW);
}

/** 트리 메뉴 "탐색기에서 보기"(macOS 는 Finder) */
export const REVEAL_LABEL = process.platform === "darwin" ? "Finder에서 보기" : "탐색기에서 보기";

/** 트리에서 이름이 정확히 같은 행. */
export function treeRow(page: Page, label: string): Locator {
  return page.locator(".tree-row").filter({ has: page.locator(".tree-label").getByText(label, { exact: true }) });
}

export function statusBar(page: Page): Locator {
  return page.locator(".status-bar");
}

export function editorBody(page: Page): Locator {
  return page.locator(".note-body .ProseMirror");
}

/** 트리 행을 다른 행 위로 끌어다 놓는다. dnd-kit 는 5px 이상 움직여야 끌기를 시작한다. */
export async function dragRow(page: Page, from: string, to: string): Promise<void> {
  const source = await treeRow(page, from).boundingBox();
  const target = await treeRow(page, to).boundingBox();
  if (source === null || target === null) throw new Error(`행을 찾지 못했다: ${from} → ${to}`);
  await page.mouse.move(source.x + 40, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + 50, source.y + source.height / 2 + 10, { steps: 4 });
  await page.mouse.move(target.x + 40, target.y + target.height / 2, { steps: 12 });
  await page.mouse.up();
  await clicksPassAgain(page);
}

/** dnd-kit 는 끌기를 놓은 뒤 50ms 동안 문서의 클릭을 막는다. 다음 클릭이 삼켜지지 않게 풀릴 때까지 기다린다. */
export async function clicksPassAgain(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    let passed = false;
    probe.addEventListener("click", () => (passed = true));
    probe.dispatchEvent(new MouseEvent("click", { bubbles: false }));
    probe.remove();
    return passed;
  });
}

/** 앱의 IPC 로 Vault 를 꾸린다. 준비 단계라 화면 조작을 거치지 않는다. */
export async function seed(page: Page, build: string): Promise<void> {
  await page.evaluate(`(async () => { const v = window.devnote.vault; ${build} })()`);
  await page.evaluate("location.reload()");
  await page.locator(".tree-panel").waitFor();
}

export async function openNote(page: Page, title: string): Promise<void> {
  await treeRow(page, title).click();
  await editorBody(page).waitFor();
}

const MAC = process.platform === "darwin";

/**
 * OS 마다 다른 글 이동 키. macOS 는 Home·End 가 커서를 옮기지 않고 화면만 넘긴다.
 * Ctrl(macOS 는 Cmd) 단축키는 Playwright 의 "ControlOrMeta+…" 로 누른다.
 */
export const caretKeys = {
  documentStart: MAC ? "Meta+ArrowUp" : "Control+Home",
  documentEnd: MAC ? "Meta+ArrowDown" : "Control+End",
  selectToDocumentEnd: MAC ? "Meta+Shift+ArrowDown" : "Control+Shift+End",
  selectToLineStart: MAC ? "Meta+Shift+ArrowLeft" : "Shift+Home",
} as const;

/** 본문 커서 자리에 [[ 로 노트 링크를 넣는다. 찾은 목록에 그 노트가 뜬 뒤에 고른다 */
export async function insertNoteLink(page: Page, query: string, title: string): Promise<void> {
  await page.keyboard.type(`[[${query}`);
  await expect(page.getByRole("listbox", { name: "노트 링크" }).getByRole("option").first()).toContainText(title);
  await page.keyboard.press("Enter");
}

/** 본문 끝에 글을 덧붙인다. */
export async function typeAtEnd(page: Page, text: string): Promise<void> {
  await editorBody(page).click();
  await page.keyboard.press(caretKeys.documentEnd);
  await page.keyboard.insertText(text);
}

/** 파일 링크를 열면 실제 프로그램 대신 여기에 "open <경로>"·"reveal <경로>" 를 적는다 */
export function openedFilesLog(vault: string): string {
  return join(vault, ".opened-files.log");
}

/** 내보내기가 저장 창 없이 쓰는 폴더 */
export function exportFolder(vault: string): string {
  return join(vault, ".exports");
}

export function noteFile(vault: string, ...segments: string[]): string {
  return join(vault, "notes", ...segments);
}

export const readText = (path: string): Promise<string> => readFile(path, "utf8");

/** 노트 파일의 첫 문단을 바꿔 쓴다(없으면 넣는다). 다른 프로그램이 고친 것처럼. */
export async function rewriteFirstParagraph(path: string, text: string): Promise<void> {
  const html = await readFile(path, "utf8");
  const paragraph = `<p>${text}</p>`;
  const next = /<p>[\s\S]*?<\/p>/.test(html)
    ? html.replace(/<p>[\s\S]*?<\/p>/, paragraph)
    : html.replace("</article>", `  ${paragraph}\n</article>`);
  if (next === html) throw new Error("노트 파일을 바꾸지 못했다");
  await writeFile(path, next, "utf8");
}

/** 캔버스로 그린 PNG 를 클립보드 붙여넣기처럼 본문에 보낸다. 캡처 도구가 넣는 것과 같은 image/png 하나다. */
export async function pasteImage(page: Page, width: number, height: number): Promise<void> {
  await editorBody(page).evaluate(
    async (target, size) => {
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("canvas 없음");
      context.fillStyle = "#1c7ed6";
      context.fillRect(0, 0, size.width, size.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob === null) throw new Error("PNG 를 만들지 못했다");
      const data = new DataTransfer();
      data.items.add(new File([blob], "capture.png", { type: "image/png" }));
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    },
    { width, height },
  );
}

/** 클립보드의 그림: 크기, 왼쪽 위 점의 색(#rrggbb), 흰색이 아닌 점이 있나. shotPath 를 주면 PNG 를 거기 쓴다 */
export async function clipboardImage(page: Page, shotPath?: string): Promise<{ readonly width: number; readonly height: number; readonly corner: string; readonly drawn: boolean }> {
  const read = await page.evaluate(async () => {
    const item = (await navigator.clipboard.read()).find((entry) => entry.types.includes("image/png"));
    if (item === undefined) return null;
    const blob = await item.getType("image/png");
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("canvas 없음");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const hex = (index: number): string => [0, 1, 2].map((offset) => (pixels[index + offset] ?? 0).toString(16).padStart(2, "0")).join("");
    let drawn = false;
    for (let index = 0; index < pixels.length && !drawn; index += 4) drawn = hex(index) !== "ffffff";
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { width: bitmap.width, height: bitmap.height, corner: `#${hex(0)}`, drawn, base64: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")) };
  });
  if (read === null) throw new Error("클립보드에 그림이 없다");
  if (shotPath !== undefined) await writeFile(shotPath, Buffer.from(read.base64, "base64"));
  return { width: read.width, height: read.height, corner: read.corner, drawn: read.drawn };
}
