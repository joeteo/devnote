import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, type Page } from "@playwright/test";
import { joinNote, splitNote } from "../../src/mcp/note-parts.js";
import { TEST_APP_SWITCHES, closeApp, closeSettingsWithEscape, editorBody, expect, fitTestWindow, openNote, openSettings, prepareProfile, seed, settingsRoot, test, treeRow } from "./app.js";
import { imageEditorDialog, leave, openImageEditor } from "./image-editor-kit.js";

/**
 * 영어 화면(설계서 12.1절). 주요 화면을 차례로 열어 앱 문구에 한글이 남지 않았는지 본다.
 * 노트 내용은 사용자의 글이라 보지 않는다(시험 노트도 영어로 만든다)
 */
test.use({ language: "en" });

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;

/** 화면에 있는 앱 문구(글·aria-label·title·placeholder)에서 한글이 든 줄 */
async function koreanOnScreen(page: Page): Promise<string[]> {
  const text = await page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    for (const content of clone.querySelectorAll(".note-body .ProseMirror")) content.remove();
    const attributes = [...document.querySelectorAll("[aria-label], [title], [placeholder], [data-placeholder]")].flatMap((element) =>
      ["aria-label", "title", "placeholder", "data-placeholder"].map((name) => element.getAttribute(name) ?? ""),
    );
    return [clone.textContent ?? "", ...attributes].join("\n");
  });
  return text.split("\n").filter((line) => HANGUL.test(line));
}

async function expectEnglish(page: Page): Promise<void> {
  await expect.poll(() => koreanOnScreen(page)).toEqual([]);
}

/** 노트 본문만 바꿔 앱으로 저장한다 */
async function saveBody(page: Page, folder: string, fileName: string, body: string): Promise<void> {
  const current = await page.evaluate(({ path, name }) => window.devnote.vault.readNote(path, name), { path: folder, name: fileName });
  const reply = await page.evaluate(({ path, name, next }) => window.devnote.vault.saveNote(path, name, next), { path: folder, name: fileName, next: joinNote(splitNote(current), body) });
  if (!reply.ok) throw new Error(`not a valid note: ${JSON.stringify(reply.violations)}`);
}

test("영어 화면: 셸·명령·설정·트리·기록·내보내기·찾기에 한글 문구가 없다", async ({ app, page }) => {
  await seed(page, "const { path } = await v.createCategory('', 'Firmware'); await v.createNote(path, 'UART setup');");
  await treeRow(page, "Firmware").click();
  await openNote(page, "UART setup");
  await editorBody(page).click();
  await page.keyboard.insertText("Baud rate 115200");
  await expectEnglish(page);

  // / 메뉴
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(page.getByRole("listbox")).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");

  // 명령 팔레트(모든 명령 이름)
  await page.keyboard.press("ControlOrMeta+Shift+P");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");

  // 단축키 목록
  await page.keyboard.press("ControlOrMeta+/");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");

  // 설정의 모든 섹션
  const settingsWindow = await openSettings(app, page, "Settings");
  const settings = settingsRoot(settingsWindow);
  for (const section of ["General", "Appearance", "MCP", "About"]) {
    await settings.getByRole("button", { name: section, exact: true }).click();
    await expectEnglish(settingsWindow);
  }
  await expect(settingsWindow).toHaveTitle(/^Settings - /);
  await closeSettingsWithEscape(settingsWindow);

  // 트리 우클릭 메뉴, 버전 기록, 내보내기
  await treeRow(page, "UART setup").click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await expectEnglish(page);
  await page.getByRole("menuitem", { name: "Version history" }).click();
  await expect(page.getByRole("dialog", { name: /Version history/ })).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");
  await treeRow(page, "UART setup").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Export…" }).click();
  await expect(page.getByRole("dialog", { name: /Export/ })).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");

  // 휴지통
  await page.getByRole("button", { name: "Trash" }).click();
  await expect(page.getByRole("dialog", { name: "Trash" })).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");

  // 모든 노트에서 찾기
  await page.keyboard.press("ControlOrMeta+Shift+F");
  await page.keyboard.insertText("baud");
  await expect(page.locator(".search-panel")).toContainText("UART setup");
  await expectEnglish(page);
});

test("영어 화면: 다이어그램 편집과 이미지 편집에 한글 문구가 없다", async ({ page }) => {
  await seed(page, "await v.createNote('', 'Pictures');");
  const png = await page.screenshot({ type: "png" });
  const image = await page.evaluate((bytes) => window.devnote.vault.importImage(new Uint8Array(bytes)), [...png]);
  const fileName = await page.evaluate(async () => (await window.devnote.vault.tree()).children.find((node) => node.kind === "note")?.fileName ?? "");
  await saveBody(
    page,
    "",
    fileName,
    `<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD
  start[Start] --&gt; done[Done]</code></pre><figcaption>Boot</figcaption></figure>
<figure data-img="${image.imageId}"><img src="" width="${image.width}" height="${image.height}"><figcaption>Window</figcaption></figure>`,
  );
  await page.evaluate("location.reload()");
  await openNote(page, "Pictures");

  await editorBody(page).locator("figure[data-diagram] svg").dblclick();
  const diagram = page.getByRole("dialog", { name: "Edit diagram" });
  await expect(diagram).toBeVisible();
  await expectEnglish(page);
  await page.keyboard.press("Escape");
  await expect(diagram).toHaveCount(0);

  await openImageEditor(page);
  await expect(await imageEditorDialog(page)).toBeVisible();
  await expectEnglish(page);
  await leave(page);
});

test("영어 화면: 설정에서 한국어로 바꾸면 두 창을 다시 읽어 한국어가 되고, 다시 영어로 돌아온다", async ({ app, page }) => {
  const settings = await openSettings(app, page, "Settings");
  await settingsRoot(settings).getByRole("button", { name: "Language" }).click();
  await settings.getByRole("listbox", { name: "Language" }).getByRole("option", { name: "한국어" }).click();
  await expect(page.getByRole("button", { name: "설정" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe("ko");
  await expect(settingsRoot(settings).getByRole("button", { name: "언어" })).toBeVisible();

  await settingsRoot(settings).getByRole("button", { name: "언어" }).click();
  await settings.getByRole("listbox", { name: "언어" }).getByRole("option", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
  await expect(settingsRoot(settings).getByRole("button", { name: "Language" })).toBeVisible();
});

test("영어 화면: 첫 화면과 새 Vault 의 샘플 노트가 영어다", async () => {
  const home = await mkdtemp(join(tmpdir(), "devnote-english-"));
  const profile = join(home, "profile");
  await prepareProfile(profile, "en");
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[0] !== "DEVNOTE_VAULT" && entry[1] !== undefined),
  );
  const app = await electron.launch({ args: [".", ...TEST_APP_SWITCHES], env: { ...env, DEVNOTE_USER_DATA: profile, DEVNOTE_TRASH: join(home, "trash") } });
  try {
    const page = await app.firstWindow();
    await fitTestWindow(app);
    await expect(page.getByRole("heading", { name: "DevNote" })).toBeVisible();
    await expectEnglish(page);

    await page.getByRole("button", { name: "Change location…" }).waitFor();
    // 앱이 응답 전에 창을 새로 읽을 수 있으니 응답을 기다리지 않고 바뀐 화면을 기다린다
    await page.evaluate((folder) => {
      void window.devnote.app.switchVault(folder);
    }, join(home, "vault"));
    await page.locator(".tree-panel").waitFor();
    await expect(treeRow(page, "Getting started")).toBeVisible();
    await treeRow(page, "Getting started").click();
    await expect(treeRow(page, "Welcome to DevNote")).toBeVisible();
  } finally {
    await closeApp(app);
    await rm(home, { recursive: true, force: true });
  }
});
