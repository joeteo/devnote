import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { layoutOf, noteFileNameOf } from "../../src/main/vault/layout.js";
import { createVersionStore, type VersionAuthor } from "../../src/main/vault/versions.js";
import { diagramEditorText } from "../../src/renderer/diagram/messages/index.js";
import { editorText } from "../../src/renderer/editor/messages/index.js";
import { exportText } from "../../src/renderer/export/messages/index.js";
import { historyText } from "../../src/renderer/history/messages/index.js";
import { imageEditorText } from "../../src/renderer/image-editor/messages/index.js";
import { shellText } from "../../src/renderer/shell/messages/index.js";
import { treeText } from "../../src/renderer/tree/messages/index.js";
import { renderText } from "../../src/shared/render/messages/index.js";
import { sceneText } from "../../src/shared/scene/messages/index.js";
import { toSafeSegment } from "../../src/shared/vault-model/index.js";
import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, treeRow } from "../../tests/e2e/app.js";
import { chooseTool, click, drag, imageBox, imageEditorDialog, leave, openImageEditor } from "../../tests/e2e/image-editor-kit.js";
import { SAMPLE_CONTENT } from "../sample-vault/content/index.js";
import type { Camera, Region } from "./camera.js";
import { fakeClaudeEnvironment } from "./fake-claude.js";
import { McpDriver } from "./mcp-driver.js";
import type { Scene, Session } from "./recorder.js";
import { SCENE_TEXT, type SceneText } from "./scene-text/index.js";
import { PdfViewer } from "./pdf-viewer.js";
import { Terminal } from "./terminal.js";

/**
 * 녹화할 장면. 샘플 노트가 열린 앱에서 시작한다. 새 노트가 필요한 장면은 prepare 로 녹화 전에 연다.
 * 앱 화면 문구는 앱의 메시지 묶음에서, 장면이 치는 글은 scene-text 에서 세션 언어로 읽는다
 */

const TYPE_DELAY = 70;

/** 새로 만든 Vault 에서 그 이름의 폴더가 갖는 경로(앱이 이름을 폴더 이름으로 바꾸는 규칙) */
function folderPath(folder: string): string {
  return toSafeSegment(folder);
}

/** 샘플 폴더에 그 언어의 제목으로 빈 노트를 만들어 연다 */
function blankNote(titleOf: (text: SceneText) => string): (session: Session) => Promise<void> {
  return async ({ page, language, pointer }) => {
    const { folder } = SAMPLE_CONTENT[language];
    const title = titleOf(SCENE_TEXT[language]);
    await seed(page, `await v.createNote(${JSON.stringify(folderPath(folder))}, ${JSON.stringify(title)});`);
    // 새로 고친 뒤 트리가 다 그려지면 폴더가 펼쳐져 있는지 본다
    await treeRow(page, folder).waitFor();
    await page.waitForTimeout(500);
    if (!(await treeRow(page, title).isVisible())) await pointer.click(treeRow(page, folder));
    await openNote(page, title);
    await pointer.click(editorBody(page));
    await pointer.moveTo(0, 0);
    await page.waitForTimeout(600);
  };
}

/** 그 요소가 보이는 곳으로 카메라를 옮긴다. grow 만큼 사방으로 넓힌다 */
async function focusOn(camera: Camera, target: Locator, grow = 0, duration?: number): Promise<void> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("카메라를 옮길 요소가 보이지 않는다");
  camera.focus({ x: box.x - grow, y: box.y - grow, width: box.width + grow * 2, height: box.height + grow * 2 }, duration);
}

/** 맞는 요소를 모두 감싸는 곳으로 카메라를 옮긴다(그림 속 도형들처럼 흩어진 것) */
async function focusOnAll(camera: Camera, targets: Locator, grow = 0, duration?: number): Promise<void> {
  const boxes = await targets.evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })),
  );
  if (boxes.length === 0) throw new Error("카메라를 옮길 요소가 보이지 않는다");
  const left = Math.min(...boxes.map((box) => box.left)) - grow;
  const top = Math.min(...boxes.map((box) => box.top)) - grow;
  const right = Math.max(...boxes.map((box) => box.right)) + grow;
  const bottom = Math.max(...boxes.map((box) => box.bottom)) + grow;
  camera.focus({ x: left, y: top, width: right - left, height: bottom - top }, duration);
}

/**
 * 새 노트에 글을 치는 장면의 카메라 자리. 서식 막대부터 본문 위쪽까지다.
 * 본문 칸 너비를 기준으로 잡아 창 크기가 달라도 같은 곳을 본다
 */
async function writingArea(page: Page, height = 400): Promise<Region> {
  const body = await editorBody(page).boundingBox();
  const toolbar = await page.locator(".editor-toolbar").first().boundingBox();
  if (body === null || toolbar === null) throw new Error("본문이 보이지 않는다");
  return { x: body.x - 24, y: toolbar.y, width: body.width + 48, height };
}

/** 새 노트에 글을 치는 장면. 녹화가 시작되면 서식 막대와 본문 위쪽으로 다가가 글자가 크게 보이게 한다 */
function closeUp(scene: Scene, height?: number): Scene {
  return {
    ...scene,
    async act(session) {
      session.camera.focus(await writingArea(session.page, height), 1.0);
      await scene.act(session);
    },
  };
}

async function typeSlowly(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text, { delay: TYPE_DELAY });
}

/** 찾기 칸에 한 글자씩 넣는다. 한글은 입력기를 거치지 않고 음절째 들어간다 */
async function typeQuery(page: Page, query: string, pause: number): Promise<void> {
  for (const character of Array.from(query)) {
    await page.keyboard.insertText(character);
    await page.waitForTimeout(pause);
  }
}

/** 인자가 든 메시지에서 인자 자리를 아무 글이나 맞게 한 정규식 */
function messagePattern(message: (value: string) => string): RegExp {
  const marker = "\x00";
  const parts = message(marker).split(marker).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(parts.join(".+"));
}

/** PNG 를 클립보드 붙여넣기처럼 본문에 보낸다 */
async function pastePng(page: Page, png: Buffer): Promise<void> {
  await editorBody(page).evaluate(async (target, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "capture.png", { type: "image/png" }));
    target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, png.toString("base64"));
}

/** 이미지를 다른 이미지 위로 끌어 놓는다. Electron 의 OS 끌기 루프는 Playwright 가 몰 수 없어 DragEvent 를 직접 보낸다 */
async function dropImageBeside(page: Page, from: number, to: number, xRatio: number): Promise<void> {
  await editorBody(page).evaluate(
    (root, args) => {
      const images = Array.from(root.querySelectorAll<HTMLImageElement>("figure[data-img] img"));
      const source = images[args.from];
      const target = images[args.to];
      if (source === undefined || target === undefined) throw new Error("이미지가 없다");
      const data = new DataTransfer();
      const at = (element: Element, x: number) => {
        const rect = element.getBoundingClientRect();
        return { clientX: rect.left + rect.width * x, clientY: rect.top + rect.height / 2 };
      };
      source.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: data, ...at(source, 0.5) }));
      target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data, ...at(target, args.xRatio) }));
      target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data, ...at(target, args.xRatio) }));
      source.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: data }));
    },
    { from, to, xRatio },
  );
}

// README 와 사이트가 함께 쓰는 장면

/** 샘플 흐름도를 그림 위에서 고치고(도형 글자, 강조 색), 이어서 코드로 단계를 더하면 그림이 따라온다 */
export const diagramScene: Scene = {
  async act({ page, language, camera, pointer }) {
    const text = diagramEditorText.in(language);
    const edit = SCENE_TEXT[language].diagramEdit;
    const diagram = editorBody(page).locator("figure[data-diagram]").first();
    await diagram.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await pointer.dblclick(diagram.locator("svg"));
    const dialog = page.getByRole("dialog", { name: text.editDiagram });
    await dialog.waitFor();
    const shape = (label: string) => dialog.getByText(label, { exact: true }).first();
    await expect(shape(edit.rename.from)).toBeVisible();
    await page.waitForTimeout(500);
    await focusOnAll(camera, dialog.locator("g.node"), 40);
    await page.waitForTimeout(1000);

    await pointer.dblclick(shape(edit.rename.from));
    await page.waitForTimeout(300);
    await page.keyboard.press("ControlOrMeta+A");
    for (const character of Array.from(edit.rename.to)) {
      await page.keyboard.insertText(character);
      await page.waitForTimeout(90);
    }
    await page.keyboard.press("Enter");
    await expect(shape(edit.rename.to)).toBeVisible();
    await page.waitForTimeout(700);

    // 이름을 바꾸면 그림을 다시 그려 고른 것과 메뉴가 사라질 수 있다. 다 그린 뒤 다시 골라 칠한다
    await expect(async () => {
      await pointer.click(shape(edit.accent), { timeout: 2000 });
      await page.waitForTimeout(400);
      await pointer.click(dialog.getByRole("button", { name: text.color, exact: true }), { timeout: 2000 });
      await page.waitForTimeout(500);
      await pointer.click(dialog.getByRole("button", { name: text.accentNamed(text.accentRed) }), { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);

    camera.reset();
    await pointer.click(dialog.getByRole("button", { name: text.code }));
    const code = dialog.getByRole("textbox", { name: text.mermaidCode });
    await pointer.click(code);
    await code.press("ControlOrMeta+End");
    await page.waitForTimeout(700);
    for (const part of SCENE_TEXT[language].diagram.codeParts) {
      await code.pressSequentially(part, { delay: 70 });
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(1200);
    await pointer.click(dialog.getByRole("button", { name: new RegExp(text.done) }).first());
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(1200);
  },
};

export const searchScene: Scene = {
  async act({ page, language, pointer }) {
    const { query, hits } = SCENE_TEXT[language].search;
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.waitForTimeout(500);
    await typeQuery(page, query, 350);
    await page.waitForTimeout(900);
    await pointer.click(page.getByText(hits[0], { exact: false }).first());
    await page.waitForTimeout(1200);
    await pointer.click(page.getByText(hits[1], { exact: false }).first());
    await page.waitForTimeout(900);
  },
};

export const slashMenuScene: Scene = {
  async act({ page, language, camera, pointer }) {
    const text = SCENE_TEXT[language];
    const body = editorBody(page);
    const heading = await body.locator("h2").first().boundingBox();
    const column = await body.boundingBox();
    if (heading === null || column === null) throw new Error("본문이 보이지 않는다");
    camera.focus({ x: column.x - 24, y: heading.y - 30, width: column.width + 48, height: 420 }, 0.9);
    await pointer.click(body.locator("h2").first());
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    for (const key of Array.from(`/${text.blockQuery.table}`)) {
      await page.keyboard.type(key, { delay: 120 });
    }
    await expect(page.getByRole("listbox").first()).toBeVisible();
    await page.waitForTimeout(700);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    for (const [index, cell] of text.slashMenu.cells.entries()) {
      if (index > 0) await page.keyboard.press("Tab");
      await page.keyboard.type(cell, { delay: 110 });
    }
  },
};

// README 장면

/** 설정 → MCP 에서 Claude Code 에 연결한다. 진짜 claude 대신 가짜 CLI 를 부른다 */
export const mcpConnectScene: Scene = {
  environment: fakeClaudeEnvironment,
  async act({ page, language, camera, pointer }) {
    const text = shellText.in(language);
    await pointer.click(page.getByRole("button", { name: text.settings, exact: true }));
    const dialog = page.getByRole("dialog", { name: text.settings });
    await dialog.waitFor();
    await page.waitForTimeout(400);
    await focusOn(camera, dialog, 20);
    await page.waitForTimeout(500);
    await pointer.click(dialog.getByRole("button", { name: text.mcpSection, exact: true }));
    const row = dialog.getByRole("group", { name: "Claude Code" });
    await expect(row.getByText(text.statusDisconnected)).toBeVisible();
    await page.waitForTimeout(1200);
    await pointer.click(row.getByRole("button", { name: text.connect, exact: true }));
    await expect(row.getByText(text.statusConnected, { exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
  },
};

// 사이트 기능 페이지 장면

export const markdownInputScene: Scene = closeUp({
  prepare: blankNote((text) => text.markdownInput.title),
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language].markdownInput;
    await typeSlowly(page, text.heading);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.boldItem);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.nextItem);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.todo);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.inlineLine);
    await page.keyboard.press("Enter");
    await typeSlowly(page, "```c ");
    await typeSlowly(page, text.code);
    await page.waitForTimeout(800);
  },
});

export const markdownPasteScene: Scene = closeUp({
  prepare: blankNote((text) => text.markdownPaste.title),
  async act({ app, page, language, pointer }) {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), SCENE_TEXT[language].markdownPaste.markdown);
    await page.waitForTimeout(600);
    await page.keyboard.press("ControlOrMeta+v");
    await page.waitForTimeout(1500);
  },
});

export const tableScene: Scene = closeUp({
  prepare: blankNote((text) => text.table.title),
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language];
    const editor = editorText.in(language);
    await typeSlowly(page, `/${text.blockQuery.table}`);
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    for (const [index, cell] of text.table.cells.entries()) {
      if (index > 0) await page.keyboard.press("Tab");
      if (cell !== "") await typeSlowly(page, cell);
    }
    const body = editorBody(page);
    const menu = page.getByRole("menu", { name: editor.table });
    const cells = body.locator("td");
    await pointer.click(cells.nth(2));
    await page.keyboard.down("Shift");
    await pointer.click(cells.nth(5));
    await page.keyboard.up("Shift");
    await page.waitForTimeout(400);
    await pointer.click(cells.nth(2), { button: "right" });
    await page.waitForTimeout(500);
    await pointer.click(menu.getByRole("menuitem", { name: editor.mergeCells }));
    const merged = body.locator("td[rowspan='2']");
    await pointer.click(merged);
    await typeSlowly(page, text.table.mergedCell);
    for (const item of [editor.alignCenter, editor.alignMiddle, editor.cellBackgroundNamed(editor.colorName("yellow"))]) {
      await pointer.click(merged, { button: "right" });
      await page.waitForTimeout(500);
      await pointer.click(menu.getByRole("menuitemradio", { name: item }));
      await page.waitForTimeout(300);
    }
    const header = await body.locator("th").first().boundingBox();
    if (header === null) throw new Error("칸이 보이지 않는다");
    const edgeX = header.x + header.width - 1;
    const middleY = header.y + header.height / 2;
    await pointer.moveTo(edgeX - 20, middleY);
    await pointer.moveTo(edgeX, middleY);
    await page.mouse.down();
    await pointer.moveTo(edgeX - 120, middleY);
    await page.mouse.up();
    await page.waitForTimeout(600);
  },
});

export const codeBlockScene: Scene = closeUp({
  prepare: blankNote((text) => text.codeBlock.title),
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language];
    const editor = editorText.in(language);
    await typeSlowly(page, `/${text.blockQuery.codeBlock}`);
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    for (const [index, line] of text.codeBlock.lines.entries()) {
      if (index > 0) await page.keyboard.press("Enter");
      await page.keyboard.type(line, { delay: 35 });
    }
    const block = editorBody(page).locator(".code-block");
    await page.waitForTimeout(500);
    await pointer.click(block.getByRole("button", { name: editor.codeLanguage }));
    await page.waitForTimeout(500);
    await page.keyboard.type("c", { delay: 150 });
    await page.waitForTimeout(400);
    await pointer.click(page.getByRole("option", { name: "C", exact: true }));
    await page.waitForTimeout(800);
    await pointer.hover(block);
    await page.waitForTimeout(400);
    await pointer.click(block.getByRole("button", { name: editor.copyCode }));
    await page.waitForTimeout(1000);
  },
});

export const mathScene: Scene = closeUp({
  prepare: blankNote((text) => text.math.title),
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language].math;
    await typeSlowly(page, text.before);
    await typeSlowly(page, text.inline);
    await typeSlowly(page, text.after);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.block);
    await page.waitForTimeout(900);
    await pointer.click(editorBody(page).locator(".math-block"));
    // 수식 입력칸의 이름은 언어와 관계없이 LaTeX 다
    const input = page.getByRole("textbox", { name: "LaTeX" });
    await input.press("End");
    await page.waitForTimeout(300);
    await input.pressSequentially(text.blockAppend, { delay: TYPE_DELAY });
    await page.waitForTimeout(500);
    await input.press("Enter");
    await page.waitForTimeout(600);
  },
});

export const calloutScene: Scene = closeUp({
  prepare: blankNote((text) => text.callout.title),
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language];
    const slash = `/${text.blockQuery.callout}`;
    await typeSlowly(page, slash);
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.callout.tip);
    const first = editorBody(page).locator(".callout").first();
    await pointer.click(first.getByRole("button", { name: editorText.in(language).calloutType }));
    await page.waitForTimeout(600);
    await pointer.click(page.getByRole("option", { name: renderText.in(language).calloutTip, exact: true }));
    await page.waitForTimeout(400);
    await pointer.click(first);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await typeSlowly(page, slash);
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.callout.next);
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await page.waitForTimeout(500);
    for (let step = 0; step < 5; step += 1) {
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(180);
    }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
  },
});

/** 글을 다 쓴 뒤 앞에서부터 글자 수로 골라 색을 입힌다. 색을 입힌 바로 뒤에 이어 치면 그 색이 따라온다 */
export const textFormatScene: Scene = closeUp({
  prepare: blankNote((text) => text.textFormat.title),
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language].textFormat;
    const editor = editorText.in(language);
    const body = editorBody(page);
    const typed = text.lead + text.subscript + text.middle + text.superscript + text.tail;
    const select = async (part: string) => {
      const from = typed.indexOf(part);
      if (from < 0) throw new Error(`친 글에 없다: ${part}`);
      await body.focus();
      await page.keyboard.press("Home");
      for (let step = 0; step < from; step += 1) await page.keyboard.press("ArrowRight");
      for (let step = 0; step < part.length; step += 1) await page.keyboard.press("Shift+ArrowRight");
      await page.waitForTimeout(300);
    };
    await typeSlowly(page, text.lead);
    await pointer.click(page.getByRole("button", { name: editor.subscript }));
    await typeSlowly(page, text.subscript);
    await pointer.click(page.getByRole("button", { name: editor.subscript }));
    await typeSlowly(page, text.middle);
    await page.keyboard.press("ControlOrMeta+Shift+Equal");
    await typeSlowly(page, text.superscript);
    await page.keyboard.press("ControlOrMeta+Shift+Equal");
    await typeSlowly(page, text.tail);
    await select(text.colored);
    await pointer.click(page.getByRole("button", { name: editor.textColor }));
    await page.waitForTimeout(400);
    await pointer.click(page.getByRole("button", { name: editor.colorName("red"), exact: true }));
    await select(text.highlighted);
    await pointer.click(page.getByRole("button", { name: editor.highlight }));
    await page.waitForTimeout(400);
    await pointer.click(page.getByRole("button", { name: editor.highlightNamed(editor.colorName("yellow")) }));
    await body.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(300);
    await page.keyboard.press("ControlOrMeta+Alt+f");
    const footnote = page.getByRole("textbox", { name: editor.footnoteText });
    await footnote.pressSequentially(text.footnote, { delay: TYPE_DELAY });
    await page.waitForTimeout(300);
    await footnote.press("Enter");
    await page.keyboard.type(".");
    await page.waitForTimeout(800);
  },
});

/** Ctrl+P 로 노트를 찾아 열고, Ctrl+Shift+P 로 명령을 찾아 콜아웃을 넣는다. 녹화 전에 폴더 둘에 노트를 채우고 둘러보기 노트를 연다 */
export const quickOpenScene: Scene = {
  async prepare({ page, language, pointer }) {
    const { notes } = SCENE_TEXT[language].quickOpen;
    const sample = SAMPLE_CONTENT[language];
    const folders = [...new Set(notes.map((note) => note.folder))];
    const createFolders = folders.map((folder) => `await v.createCategory('', ${JSON.stringify(folder)});`);
    const createNotes = notes.map(({ folder, title, body }) => {
      const [f, t, b] = [folderPath(folder), title, body].map((value) => JSON.stringify(value));
      return `{ const n = (await v.createNote(${f}, ${t})).result.note; const h = await v.readNote(${f}, n.fileName); await v.saveNote(${f}, n.fileName, h.replace('</h1>', '</h1>' + ${b})); }`;
    });
    await seed(page, [...createFolders, ...createNotes].join(" "));
    await treeRow(page, sample.folder).waitFor();
    await page.waitForTimeout(500);
    if (!(await treeRow(page, sample.mainTitle).isVisible())) await pointer.click(treeRow(page, sample.folder));
    await openNote(page, sample.mainTitle);
    await pointer.moveTo(0, 0);
    await page.waitForTimeout(600);
  },
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language].quickOpen;
    const shell = shellText.in(language);
    const target = text.notes[0]?.title ?? "";
    await page.keyboard.press("ControlOrMeta+P");
    const quickOpen = page.getByRole("dialog", { name: shell.quickOpen });
    await quickOpen.waitFor();
    await page.waitForTimeout(900);
    await page.keyboard.type(text.query, { delay: 250 });
    await expect(quickOpen.getByRole("option").first()).toContainText(target);
    await page.waitForTimeout(900);
    await page.keyboard.press("Enter");
    await expect(page.locator(".note-title")).toHaveValue(target);
    await page.waitForTimeout(1000);

    await pointer.click(editorBody(page));
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+Shift+P");
    const commands = page.getByRole("dialog", { name: shell.commandPalette });
    await commands.waitFor();
    await page.waitForTimeout(900);
    await typeQuery(page, text.commandQuery, 300);
    await page.waitForTimeout(900);
    await page.keyboard.press("Enter");
    await expect(commands).toHaveCount(0);
    await typeSlowly(page, text.calloutText);
    await page.waitForTimeout(800);
  },
};

/** [[ 로 링크를 걸고, 미리 보고, 따라가서 그 노트의 백링크에 방금 쓴 노트가 보이는 데까지 */
export const linksScene: Scene = {
  prepare: blankNote((text) => text.links.title),
  async act({ page, vault, language, pointer }) {
    const text = SCENE_TEXT[language].links;
    const editor = editorText.in(language);
    const { folder, linkedTitle } = SAMPLE_CONTENT[language];
    await typeSlowly(page, text.lead);
    await typeSlowly(page, `[[${text.linkQuery}`);
    await expect(page.getByRole("listbox", { name: editor.noteLink }).getByRole("option").first()).toContainText(linkedTitle);
    await page.waitForTimeout(800);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.tail);
    const saved = noteFile(vault, folderPath(folder), noteFileNameOf(toSafeSegment(text.title)));
    await expect.poll(() => readText(saved), { timeout: 6000 }).toContain("note://");
    const link = editorBody(page).locator("a[href^='note://']");
    await pointer.hover(link);
    await expect(page.getByRole("tooltip")).toBeVisible();
    await page.waitForTimeout(1800);
    await pointer.click(link, { modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".note-title")).toHaveValue(linkedTitle);
    // 커서가 열린 노트의 링크 위에 남아 미리보기를 띄우지 않게 비킨다
    await pointer.moveTo(700, 700);
    const backlinks = page.getByRole("region", { name: editor.backlinks });
    await expect(backlinks).toContainText(text.title);
    await page.waitForTimeout(1000);
    await pointer.hover(backlinks.getByRole("button", { name: text.title }));
    await page.waitForTimeout(800);
    await pointer.click(backlinks.getByRole("button", { name: text.title }));
    await page.waitForTimeout(1000);
  },
};

/** 버전 기록 장면의 판 본문(제목 아래 HTML). 판마다 주체와 몇 시간 전인지. 마지막은 지금 상태 */
function historyBodies(text: SceneText["history"]): { readonly versions: readonly { body: string; author: VersionAuthor; hoursAgo: number }[]; readonly current: string } {
  const { headings } = text;
  const symptom = (body: string) => `<h2>${headings.symptom}</h2><p>${body}</p>`;
  const cause = `<h2>${headings.cause}</h2><p>${text.cause}</p>`;
  const fix = `<h2>${headings.fix}</h2><p>${text.fix}</p>`;
  const checked = `<p>${text.fixChecked}</p>`;
  const prevention = `<h2>${headings.prevention}</h2><ul>${text.prevention.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  const edited = symptom(text.symptomEdited) + cause + fix + checked;
  return {
    versions: [
      { body: symptom(text.symptom), author: "user", hoursAgo: 50 },
      { body: symptom(text.symptom) + cause + fix, author: "ai", hoursAgo: 48 },
      { body: edited, author: "user", hoursAgo: 26 },
      { body: edited + prevention, author: "ai", hoursAgo: 3 },
    ],
    // 사람이 실수로 해결 절을 지웠다
    current: symptom(text.symptomEdited) + cause + prevention,
  };
}

/** AI 가 바꾼 판과 사람이 고친 판을 차례로 골라 바뀐 곳을 보고, 실수로 지운 절이 있는 판으로 되돌린다 */
export const historyScene: Scene = {
  /** 버전이 쌓인 노트를 만든다. 버전은 시간을 정해 남겨야 해서 앱의 버전 저장소에 직접 쓴다 */
  async prepare({ page, vault, language, pointer }) {
    const text = SCENE_TEXT[language].history;
    const folder = folderPath(SAMPLE_CONTENT[language].folder);
    const note = await page.evaluate(async ([category, title]) => {
      const { result } = await window.devnote.vault.createNote(category, title);
      if (!result.ok) throw new Error("노트를 만들지 못했다");
      return result.note;
    }, [folder, text.title] as const);
    const path = noteFile(vault, folder, note.fileName);
    const html = await readText(path);
    const withBody = (body: string) => html.replace("</h1>", `</h1>${body}`);
    const bodies = historyBodies(text);
    const versions = createVersionStore(layoutOf(vault));
    for (const version of bodies.versions) {
      await versions.snapshot(note.id, withBody(version.body), version.author, new Date(Date.now() - version.hoursAgo * 3_600_000).toISOString());
    }
    await page.evaluate(
      async ([category, fileName, next]) => window.devnote.vault.saveNote(category, fileName, next),
      [folder, note.fileName, withBody(bodies.current)] as const,
    );
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await openNote(page, text.title);
    await pointer.moveTo(0, 0);
    await page.waitForTimeout(600);
  },
  async act({ page, language, camera, pointer }) {
    const { title } = SCENE_TEXT[language].history;
    const history = historyText.in(language);
    await page.waitForTimeout(800);
    await pointer.click(treeRow(page, title), { button: "right" });
    await page.waitForTimeout(500);
    await pointer.click(page.getByRole("menuitem", { name: treeText.in(language).versionHistory }));
    const dialog = page.getByRole("dialog", { name: history.versionHistory });
    await dialog.waitFor();
    await focusOn(camera, dialog, 12, 0.8);
    // 지금 상태: 사람이 지운 절이 분홍으로 보인다
    await page.waitForTimeout(2400);
    // 목록은 지금 상태 다음에 최근 판부터: AI 가 더한 판 → 사람이 고친 판
    for (const index of [1, 2]) {
      await pointer.click(dialog.locator(".history-version").nth(index));
      await page.waitForTimeout(2600);
    }
    await pointer.click(dialog.locator(".history-version").nth(1));
    await page.waitForTimeout(1400);
    await pointer.click(dialog.getByRole("button", { name: history.restoreButton }));
    await expect(dialog).toHaveCount(0);
    camera.reset(0.8);
    // 지웠던 해결 절이 돌아온다
    await expect(editorBody(page)).toContainText("SystemClock_Config");
    await page.waitForTimeout(2200);
  },
};

/** 노트를 지우고 알림에서 되돌린 뒤, 다시 지워 휴지통 창에서 살린다. 우클릭으로 지워 연 노트는 그대로 둔다 */
export const trashScene: Scene = {
  async act({ page, language, pointer }) {
    const { linkedTitle } = SAMPLE_CONTENT[language];
    const tree = treeText.in(language);
    const history = historyText.in(language);
    const moveToTrash = async () => {
      await pointer.click(treeRow(page, linkedTitle), { button: "right" });
      await page.waitForTimeout(500);
      await pointer.click(page.getByRole("menuitem", { name: tree.trashMenu(1) }));
      await expect(treeRow(page, linkedTitle)).toHaveCount(0);
      await page.waitForTimeout(1200);
    };
    await moveToTrash();
    await pointer.click(statusBar(page).getByRole("button", { name: tree.undo }));
    await expect(treeRow(page, linkedTitle)).toBeVisible();
    await page.waitForTimeout(1200);
    await moveToTrash();
    await pointer.click(page.getByRole("button", { name: tree.trash, exact: true }));
    const trash = page.getByRole("dialog", { name: history.trash });
    await trash.waitFor();
    await page.waitForTimeout(1200);
    await pointer.click(trash.locator(".trash-entry", { hasText: linkedTitle }).getByRole("button", { name: history.restore }));
    await expect(treeRow(page, linkedTitle)).toBeVisible();
    await page.waitForTimeout(800);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
  },
};

/** 내보내는 동안을 몇 배로 빨리 돌릴지 */
const EXPORT_FAST_FORWARD = 8;

/** 폴더째 PDF 로. 저장 창 대신 DEVNOTE_EXPORT_DIR 에 쓴다. 만드는 동안은 빨리 돌리고, 만든 PDF 를 열어 넘겨 본다 */
export const exportScene: Scene = {
  async act({ page, language, pointer, timeline, exports }) {
    const text = exportText.in(language);
    await pointer.click(treeRow(page, SAMPLE_CONTENT[language].folder), { button: "right" });
    await page.waitForTimeout(500);
    await pointer.click(page.getByRole("menuitem", { name: treeText.in(language).exportMenu }));
    const dialog = page.getByRole("dialog", { name: text.export });
    await dialog.waitFor();
    await page.waitForTimeout(900);
    await pointer.click(dialog.getByRole("button", { name: text.showIncludedNotes }));
    await page.waitForTimeout(1200);
    await pointer.click(dialog.getByRole("radio", { name: text.pdfName }));
    await page.waitForTimeout(900);
    await pointer.click(dialog.getByLabel(text.pdfToc));
    await page.waitForTimeout(900);
    await pointer.click(dialog.getByRole("button", { name: text.exportButton }));
    await page.waitForTimeout(400);
    await timeline.fastForward(EXPORT_FAST_FORWARD, () => expect(statusBar(page)).toContainText(messagePattern(text.exported), { timeout: 30000 }));
    await page.waitForTimeout(900);
    await pointer.hover(statusBar(page).getByText(messagePattern(text.exported)));
    await page.waitForTimeout(500);
    const [pdf] = (await readdir(exports)).filter((file) => file.endsWith(".pdf"));
    if (pdf === undefined) throw new Error("내보낸 PDF 가 없다");
    const viewer = await PdfViewer.open(page, join(exports, pdf));
    await page.waitForTimeout(1500);
    for (let index = 1; index < viewer.shownPages; index += 1) {
      await viewer.showPage(index);
      await page.waitForTimeout(1200);
    }
    await page.waitForTimeout(600);
  },
};

/** 그림 장면. 붙여 넣을 캡처(PNG)를 받아 새 노트에서 시작한다. 캡션은 그림 차례대로 scene-text 에 있다 */
export function figuresScene(images: readonly Buffer[]): Scene {
  return closeUp({
    prepare: blankNote((text) => text.figures.title),
    async act({ page, language, pointer }) {
      const { captions } = SCENE_TEXT[language].figures;
      const figures = editorBody(page).locator("figure[data-img]");
      for (const [index, png] of images.entries()) {
        await pastePng(page, png);
        await expect(figures).toHaveCount(index + 1);
        await page.waitForTimeout(500);
        await pointer.click(figures.nth(index).locator("img"));
        await page.waitForTimeout(300);
        await page.keyboard.press("Enter");
        await typeSlowly(page, captions[index] ?? "");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(400);
      }
      const first = figures.first();
      await pointer.click(first.locator("img"));
      const handle = first.locator(".figure-resize-handle.bottom-right");
      const grip = await handle.boundingBox();
      if (grip === null) throw new Error("크기 손잡이가 보이지 않는다");
      await pointer.moveTo(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await pointer.moveTo(grip.x + grip.width / 2 - 140, grip.y + grip.height / 2);
      await page.mouse.up();
      await page.waitForTimeout(700);
      await dropImageBeside(page, 1, 0, 0.9);
      await page.waitForTimeout(400);
      await pointer.moveTo(5, 400);
      await page.mouse.click(5, 400);
      await page.waitForTimeout(800);
    },
  }, 620);
}

/** 이미지 편집기의 도구를 두루 쓰는 장면. 붙여 넣은 그림 하나를 편집한다. 좌표는 그림 위의 비율이다 */
export interface AnnotationPlan {
  readonly size: readonly [number, number];
  /** 반투명 채움 사각형으로 둘러쌀 곳 */
  readonly box: readonly [[number, number], [number, number]];
  /** 글상자 자리와 거기서 사각형으로 가는 화살표. 글은 scene-text 에 있다 */
  readonly note: { readonly at: [number, number]; readonly arrow: readonly [[number, number], [number, number]] };
  /** 번호를 찍을 곳 */
  readonly numbers: readonly [number, number][];
  /** 형광펜으로 그을 곳 */
  readonly highlight: readonly [[number, number], [number, number]];
  /** 모자이크로 가릴 곳 */
  readonly mosaic: readonly [[number, number], [number, number]];
}

export function annotateScene(png: Buffer, plan: AnnotationPlan): Scene {
  return {
    async prepare(session) {
      await blankNote((text) => text.annotate.title)(session);
      await pastePng(session.page, png);
      await expect(editorBody(session.page).locator("figure[data-img]")).toHaveCount(1);
      await session.pointer.moveTo(0, 0);
      await session.page.waitForTimeout(600);
    },
    async act({ page, language, camera, pointer }) {
      const text = imageEditorText.in(language);
      const color = sceneText.in(language).paletteColorName;
      await pointer.hover(editorBody(page).locator("figure img").first());
      await openImageEditor(page);
      const box = await imageBox(page, [plan.size[0], plan.size[1]]);
      const panel = page.locator(".image-tool-panel");
      // 색을 고르는 패널까지 보여야 화면 밖에서 저절로 바뀌는 것처럼 보이지 않는다
      const panelBox = await panel.boundingBox();
      if (panelBox === null) throw new Error("설정 패널이 보이지 않는다");
      const left = box.x - 24;
      const top = Math.min(box.y, panelBox.y) - 24;
      camera.focus({ x: left, y: top, width: panelBox.x + panelBox.width - left, height: box.y + box.height + 24 - top }, 0.9);
      const pick = async (group: string, name: string) => {
        await pointer.click(panel.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }));
        await page.waitForTimeout(250);
      };
      // 그리기는 편집 시험의 손(page.mouse)을 그대로 쓰고, 그 앞뒤만 포인터를 미끄러뜨린다
      const spot = ([x, y]: readonly [number, number]) => ({ x: box.x + box.width * x, y: box.y + box.height * y });
      const glide = (at: readonly [number, number]) => pointer.moveTo(spot(at).x, spot(at).y);
      const dragOn = async (from: [number, number], to: [number, number]) => {
        await glide(from);
        await drag(page, box, from, to);
        pointer.movedTo(spot(to).x, spot(to).y);
      };
      const clickOn = async (at: [number, number]) => {
        await glide(at);
        await click(page, box, at);
      };
      await page.waitForTimeout(500);

      await chooseTool(page, "r");
      await pick(text.strokeColor, color("red"));
      await pick(text.fill, text.fillTranslucent);
      await dragOn(plan.box[0], plan.box[1]);
      await page.waitForTimeout(500);

      await chooseTool(page, "t");
      await clickOn(plan.note.at);
      await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
      await page.keyboard.type(SCENE_TEXT[language].annotate.note, { delay: 90 });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await pick(text.background, color("lightYellow"));
      await pick(text.border, color("orange"));

      await chooseTool(page, "a");
      await pick(text.strokeColor, color("orange"));
      await dragOn(plan.note.arrow[0], plan.note.arrow[1]);
      await page.waitForTimeout(500);

      await chooseTool(page, "n");
      await pick(text.numberBackground, color("blue"));
      for (const at of plan.numbers) {
        await clickOn(at);
        await page.waitForTimeout(350);
      }

      await chooseTool(page, "h");
      await dragOn(plan.highlight[0], plan.highlight[1]);
      await page.waitForTimeout(400);

      await chooseTool(page, "m");
      await dragOn(plan.mosaic[0], plan.mosaic[1]);
      await page.waitForTimeout(900);

      await chooseTool(page, "v");
      await page.waitForTimeout(600);
      await leave(page);
      await page.waitForTimeout(1200);
    },
  };
}

/** AI 장면 끝에 버전 기록을 열어 AI 가 만든 것이 "AI" 로 남은 것까지 보일지 */
export interface AiSceneOptions {
  readonly showHistory: boolean;
}

/** 터미널 창 자리(창 안쪽 CSS px). 왼쪽 트리는 가리지 않아 새 노트가 생기는 것이 보인다 */
const TERMINAL_PLACEMENT = { left: 500, top: 300, width: 830, height: 430 } as const;

/** 터미널에 보일 도구 결과 한 줄. 여러 줄이면 첫 줄과 남은 줄 수 */
function firstLine(result: string): string {
  const lines = result.split("\n").filter((line) => line.trim() !== "");
  const rest = lines.length - 1;
  const head = lines[0] ?? "";
  return rest > 0 ? `${head} … +${rest} lines` : head;
}

/**
 * 트리에서 노트 ID 를 복사해 Claude Code 에 붙여 넣고 노트를 부탁한다. 도구 호출은 실제 DevNote MCP 서버로 하고
 * 결과 첫 줄을 터미널에 그대로 보인다. 앱 트리에 새 노트가 생기면 열어 훑어 내린다
 */
export function aiScene(options: AiSceneOptions): Scene {
  return {
    async act({ app, page, vault, trash, language, camera, pointer }) {
      const text = SCENE_TEXT[language].ai;
      const sample = SAMPLE_CONTENT[language];
      const tree = treeText.in(language);

      await pointer.click(treeRow(page, sample.mainTitle), { button: "right" });
      await page.waitForTimeout(600);
      await pointer.click(page.getByRole("menuitem", { name: tree.copyId, exact: true }));
      await page.waitForTimeout(500);
      const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
      const id = /\((n_[0-9a-f]+)\)/.exec(copied)?.[1];
      if (id === undefined) throw new Error(`복사한 글에 노트 ID 가 없다: ${copied}`);

      const mcp = await McpDriver.start(vault, trash);
      try {
        const terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
        const terminalRegion = { x: TERMINAL_PLACEMENT.left, y: TERMINAL_PLACEMENT.top, width: TERMINAL_PLACEMENT.width, height: TERMINAL_PLACEMENT.height };
        camera.focus(terminalRegion, 0.9);
        await page.waitForTimeout(1100);
        await terminal.paste(copied);
        await page.waitForTimeout(500);
        await terminal.type(text.request, 65);
        await page.waitForTimeout(600);
        await terminal.submit();
        await terminal.thinking(text.thinking);
        await page.waitForTimeout(1400);

        const found = await mcp.tool("find", { id });
        await terminal.tool("find", `id: "${id}"`, firstLine(found));
        await page.waitForTimeout(900);
        const guide = await mcp.tool("get_style_guide", {});
        await terminal.tool("get_style_guide", "", firstLine(guide));
        await terminal.thinking(text.writing);
        await page.waitForTimeout(1800);

        const created = await mcp.tool("create_note", { after: id, title: text.note.title, body: text.note.body });
        await terminal.tool("create_note", `after: "${id}", title: "${text.note.title}", body: "<div data-callout=…"`, firstLine(created));
        await page.waitForTimeout(700);
        // 트리에 새 노트가 생기는 것을 가까이 본다
        await expect(treeRow(page, text.note.title)).toBeVisible({ timeout: 10_000 });
        await focusOn(camera, page.locator(".tree-panel"), 0, 0.8);
        await page.waitForTimeout(1600);
        camera.focus(terminalRegion, 0.8);
        await page.waitForTimeout(700);
        await terminal.say(text.reply);
        await page.waitForTimeout(2600);
        await terminal.close();
      } finally {
        await mcp.close();
      }

      camera.reset(0.9);
      await pointer.click(treeRow(page, text.note.title));
      await expect(page.locator(".note-title")).toHaveValue(text.note.title);
      await pointer.moveTo(800, 450);
      await page.waitForTimeout(1400);
      for (let step = 0; step < 6; step += 1) {
        await page.mouse.wheel(0, 260);
        await page.waitForTimeout(650);
      }
      await page.waitForTimeout(900);

      if (!options.showHistory) return;
      const history = historyText.in(language);
      await pointer.click(treeRow(page, text.note.title), { button: "right" });
      await page.waitForTimeout(500);
      await pointer.click(page.getByRole("menuitem", { name: tree.versionHistory }));
      const dialog = page.getByRole("dialog", { name: history.versionHistory });
      await dialog.waitFor();
      await page.waitForTimeout(600);
      await focusOn(camera, dialog.locator(".history-version").nth(1), 200, 0.8);
      await page.waitForTimeout(2800);
      await page.keyboard.press("Escape");
      camera.reset(0.8);
      await page.waitForTimeout(1000);
    },
  };
}

/** AI 아키텍처 장면의 캔버스 크기(px). 노트에는 노트 폭(720)으로 줄여 보인다 */
const ARCHITECTURE_CANVAS = [1080, 600] as const;
/** 사람이 끌어 옮기는 블록(디스플레이)의 가운데: 처음 자리와 옮길 자리(캔버스 px) */
const ARCHITECTURE_MOVE = { from: [120, 455], to: [120, 530] } as const;

/** AI 가 그리는 아키텍처 블록도의 표시. 묶음 테두리 셋 안에 블록을 두고 선 색으로 전원·신호·데이터·네트워크를 가른다 */
function architectureMarks(text: SceneText["aiDiagram"]): readonly Readonly<Record<string, unknown>>[] {
  const { groups, blocks } = text;
  const group = (id: string, x: number, w: number, label: string) => ({
    id, type: "rect", x, y: 20, w, h: 560, color: "gray", line: "dashed", rounded: true, label, valign: "top", size: 13, text_color: "gray",
  });
  const block = (id: string, x: number, y: number, w: number, h: number, label: string, fill: string) => ({
    id, type: "rect", x, y, w, h, rounded: true, color: "black", width: 1.5, fill: "solid", fill_color: fill, label, size: 13, text_color: "black",
  });
  const arrow = (id: string, from: unknown, to: unknown, color: string, extra: Record<string, unknown> = {}) => ({ id, type: "arrow", from, to, color, width: 2, ...extra });
  const sensorRows = [150, 206, 262, 318];
  return [
    group("board", 20, 420, groups.board),
    group("firmware", 470, 250, groups.firmware),
    group("server", 750, 310, groups.server),
    block("charger", 45, 60, 150, 50, blocks.charger, "lightRed"),
    block("battery", 265, 60, 150, 50, blocks.battery, "lightRed"),
    ...blocks.sensors.map((label, index) => block(`sensor${index + 1}`, 45, sensorRows[index] ?? 0, 150, 44, label, "lightBlue")),
    block("mcu", 265, 150, 150, 212, blocks.mcu, "lightBlue"),
    block("display", 45, 430, 150, 50, blocks.display, "lightBlue"),
    block("radioModule", 295, 430, 120, 50, blocks.radioModule, "lightBlue"),
    block("driver", 495, 90, 200, 56, blocks.driver, "lightGreen"),
    block("processing", 495, 230, 200, 56, blocks.processing, "lightGreen"),
    block("radio", 495, 370, 200, 56, blocks.radio, "lightGreen"),
    block("collector", 780, 90, 250, 56, blocks.collector, "lightPurple"),
    block("database", 780, 230, 250, 56, blocks.database, "lightPurple"),
    block("web", 780, 370, 115, 56, blocks.web, "lightPurple"),
    block("mobile", 915, 370, 115, 56, blocks.mobile, "lightPurple"),
    arrow("chargeLine", "charger", "battery", "red"),
    arrow("powerLine", { id: "battery", side: "bottom" }, { id: "mcu", side: "top" }, "red"),
    ...sensorRows.map((_, index) => arrow(`signal${index + 1}`, { id: `sensor${index + 1}`, side: "right" }, { id: "mcu", side: "left", at: (sensorRows[index]! + 22 - 150) / 212 }, "blue")),
    arrow("displayLine", { id: "mcu", side: "bottom", at: 0.1 }, { id: "display", side: "right" }, "blue", { kind: "elbow" }),
    arrow("moduleLine", { id: "mcu", side: "bottom", at: 0.7 }, { id: "radioModule", side: "top", at: 0.625 }, "orange"),
    arrow("pipeline1", "driver", "processing", "orange"),
    arrow("pipeline2", "processing", "radio", "orange"),
    arrow("link", { id: "radio", side: "right" }, { id: "collector", side: "left" }, "green", { kind: "elbow" }),
    arrow("store", "collector", "database", "orange"),
    arrow("toWeb", { id: "database", side: "bottom", at: 0.23 }, { id: "web", side: "top" }, "orange"),
    arrow("toMobile", { id: "database", side: "bottom", at: 0.77 }, { id: "mobile", side: "top" }, "orange"),
  ];
}

/**
 * 저장소를 분석해 아키텍처를 그려 달라고 하면 AI 가 노트에 캔버스 블록도를 넣는다. 사람이 블록 하나를 끌어 옮기면
 * 연결선이 따라오고, 다시 "Wi-Fi 빼고 LoRa로" 를 부탁하면 그 블록과 연결선 이름만 바뀐다
 */
export const aiDiagramScene: Scene = {
  async act({ page, vault, trash, language, camera, pointer }) {
    const text = SCENE_TEXT[language].aiDiagram;
    const folder = folderPath(SAMPLE_CONTENT[language].folder);
    const terminalRegion = { x: TERMINAL_PLACEMENT.left, y: TERMINAL_PLACEMENT.top, width: TERMINAL_PLACEMENT.width, height: TERMINAL_PLACEMENT.height };
    const body = `<figure data-canvas="${ARCHITECTURE_CANVAS[0]}x${ARCHITECTURE_CANVAS[1]}" data-marks='${JSON.stringify(architectureMarks(text)).replace(/'/g, "&#39;")}'><figcaption>${text.caption}</figcaption></figure><p>${text.legend}</p>`;
    const figure = editorBody(page).locator("figure img").first();

    const mcp = await McpDriver.start(vault, trash);
    try {
      let terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
      camera.focus(terminalRegion, 0.9);
      await page.waitForTimeout(1000);
      await terminal.type(text.request, 65);
      await page.waitForTimeout(500);
      await terminal.submit();
      await terminal.thinking(text.reading);
      await page.waitForTimeout(1600);
      const guide = await mcp.tool("get_style_guide", { part: "images" });
      await terminal.tool("get_style_guide", 'part: "images"', firstLine(guide));
      await terminal.thinking(text.drawing);
      await page.waitForTimeout(1600);
      const created = await mcp.tool("create_note", { folder, title: text.title, body });
      await terminal.tool("create_note", `title: "${text.title}", body: "<figure data-canvas=…"`, firstLine(created));
      const noteId = /n_[0-9a-f]+/.exec(created)?.[0];
      if (noteId === undefined) throw new Error(`만든 노트 ID 가 없다: ${created}`);
      await expect(treeRow(page, text.title)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(500);
      await terminal.say(text.reply);
      await page.waitForTimeout(1800);
      await terminal.close();

      camera.reset(0.8);
      await pointer.click(treeRow(page, text.title));
      await expect(page.locator(".note-title")).toHaveValue(text.title);
      await figure.waitFor();
      await focusOn(camera, figure, 24, 0.9);
      await page.waitForTimeout(2600);

      // 사람이 블록 하나를 옮긴다. 연결선이 따라온다
      camera.reset(0.6);
      await pointer.dblclick(figure);
      await page.locator(".image-stage .excalidraw canvas").first().waitFor();
      await expect(await imageEditorDialog(page)).toBeFocused();
      const box = await imageBox(page, [ARCHITECTURE_CANVAS[0], ARCHITECTURE_CANVAS[1]]);
      const at = ([x, y]: readonly [number, number]): [number, number] => [x / ARCHITECTURE_CANVAS[0], y / ARCHITECTURE_CANVAS[1]];
      camera.focus({ x: box.x - 24, y: box.y - 24, width: box.width + 48, height: box.height + 48 }, 0.8);
      await page.waitForTimeout(1000);
      const from = at(ARCHITECTURE_MOVE.from);
      const to = at(ARCHITECTURE_MOVE.to);
      await pointer.moveTo(box.x + box.width * from[0], box.y + box.height * from[1]);
      await drag(page, box, from, to);
      pointer.movedTo(box.x + box.width * to[0], box.y + box.height * to[1]);
      await page.waitForTimeout(1400);
      await leave(page);
      camera.reset(0.6);
      await page.waitForTimeout(1000);

      // 다시 부탁하면 그 블록과 연결선 이름만 바뀐다
      const read = await mcp.tool("read_note", { id: noteId });
      const imageId = /img_[0-9A-Za-z_-]+/.exec(read)?.[0];
      if (imageId === undefined) throw new Error("노트에 캔버스 ID 가 없다");
      terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
      camera.focus(terminalRegion, 0.8);
      await page.waitForTimeout(900);
      await terminal.type(text.edit.request, 65);
      await page.waitForTimeout(500);
      await terminal.submit();
      await terminal.thinking(text.reading);
      await page.waitForTimeout(1200);
      const marks = await mcp.tool("read_image_marks", { image: imageId });
      await terminal.tool("read_image_marks", `image: "${imageId}"`, firstLine(marks));
      await page.waitForTimeout(800);
      const edited = await mcp.tool("edit_image_marks", {
        image: imageId,
        update: [{ target: "radioModule", label: text.edit.radioModule }],
      });
      await terminal.tool("edit_image_marks", `update: radioModule → "${text.edit.radioModule}"`, firstLine(edited));
      await page.waitForTimeout(500);
      await terminal.say(text.edit.reply);
      await page.waitForTimeout(1600);
      await terminal.close();
    } finally {
      await mcp.close();
    }
    // 화면 송출은 바뀐 화면만 보낸다. 터미널이 사라진 화면을 받도록 포인터를 옮긴다
    await pointer.moveTo(900, 640);
    await focusOn(camera, figure, 24, 0.9);
    await page.waitForTimeout(3000);
    camera.reset(0.8);
    await page.waitForTimeout(800);
  },
};

/** AI 그림 표시 장면의 데이터시트 그림(733×476) 위 표시. box2 는 AI 가 조금 오른쪽에 그려 사람이 끌어 맞춘다 */
const DATASHEET_MARKS = [
  { id: "box1", type: "rect", x: 213, y: 88, w: 44, h: 40, fill: "translucent" },
  { id: "box2", type: "rect", x: 252, y: 318, w: 36, h: 132, fill: "translucent" },
  { id: "box3", type: "rect", x: 362, y: 290, w: 82, h: 165, fill: "translucent" },
  { id: "box4", type: "rect", x: 490, y: 88, w: 44, h: 40, fill: "translucent" },
  { id: "n1", type: "counter", x: 203, y: 86, number: 1, color: "blue" },
  { id: "n2", type: "counter", x: 212, y: 312, number: 2, color: "blue" },
  { id: "n3", type: "counter", x: 350, y: 282, number: 3, color: "blue" },
  { id: "n4", type: "counter", x: 544, y: 86, number: 4, color: "blue" },
] as const;
const DATASHEET_SIZE = [733, 476] as const;
/** 사람이 끌어 옮기는 box2 의 가운데: AI 가 둔 자리와 맞는 자리(그림 px) */
const DATASHEET_MOVE = { from: [270, 384], to: [240, 384] } as const;

/**
 * 데이터시트 그림을 가져와 짚을 곳에 박스와 번호를 그려 달라고 하면 AI 가 표시한 그림을 노트에 넣는다(사람이 그림을 붙이지 않는다).
 * 사람이 박스 하나를 끌어 맞추고, "3번 지워 줘" 를 부탁하면 그 표시와 설명만 빠진다
 */
export function aiMarksScene(picture: Buffer): Scene {
  return {
    async act({ page, vault, trash, language, camera, pointer }) {
      const text = SCENE_TEXT[language].aiMarks;
      const folder = folderPath(SAMPLE_CONTENT[language].folder);
      const terminalRegion = { x: TERMINAL_PLACEMENT.left, y: TERMINAL_PLACEMENT.top, width: TERMINAL_PLACEMENT.width, height: TERMINAL_PLACEMENT.height };
      // AI 가 받아 둔 그림 파일. 노트에 넣을 때 앱이 Vault 로 복사한다
      const downloads = await mkdtemp(join(tmpdir(), "devnote-datasheet-"));
      const file = join(downloads, "stm32f4-figure7.png");
      await writeFile(file, picture);
      const list = `<ol>${text.steps.map((step) => `<li>${step}</li>`).join("")}</ol>`;
      const body = `<figure data-src="${file}" data-marks='${JSON.stringify(DATASHEET_MARKS)}'><figcaption>${text.caption}</figcaption></figure>${list}`;
      const figure = editorBody(page).locator("figure img").first();

      const mcp = await McpDriver.start(vault, trash);
      try {
        let terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
        camera.focus(terminalRegion, 0.9);
        await page.waitForTimeout(1000);
        await terminal.type(text.request, 45);
        await page.waitForTimeout(500);
        await terminal.submit();
        await terminal.thinking(text.finding);
        await page.waitForTimeout(1600);
        const guide = await mcp.tool("get_style_guide", { part: "all" });
        await terminal.tool("get_style_guide", 'part: "all"', firstLine(guide));
        await terminal.thinking(text.marking);
        await page.waitForTimeout(1400);
        const created = await mcp.tool("create_note", { folder, title: text.title, body });
        await terminal.tool("create_note", `title: "${text.title}", body: "<figure data-src=… data-marks=…"`, firstLine(created));
        const noteId = /n_[0-9a-f]+/.exec(created)?.[0];
        if (noteId === undefined) throw new Error(`만든 노트 ID 가 없다: ${created}`);
        await expect(treeRow(page, text.title)).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(500);
        await terminal.say(text.reply);
        await page.waitForTimeout(1800);
        await terminal.close();

        camera.reset(0.8);
        await pointer.click(treeRow(page, text.title));
        await expect(page.locator(".note-title")).toHaveValue(text.title);
        await figure.waitFor();
        await focusOn(camera, editorBody(page), 0, 0.9);
        await page.waitForTimeout(2600);

        // 사람이 조금 비껴 그려진 박스를 끌어 맞춘다
        camera.reset(0.6);
        await pointer.dblclick(figure);
        await page.locator(".image-stage .excalidraw canvas").first().waitFor();
        await expect(await imageEditorDialog(page)).toBeFocused();
        const box = await imageBox(page, [DATASHEET_SIZE[0], DATASHEET_SIZE[1]]);
        const at = ([x, y]: readonly [number, number]): [number, number] => [x / DATASHEET_SIZE[0], y / DATASHEET_SIZE[1]];
        camera.focus({ x: box.x - 24, y: box.y - 24, width: box.width + 48, height: box.height + 48 }, 0.8);
        await page.waitForTimeout(1000);
        const from = at(DATASHEET_MOVE.from);
        const to = at(DATASHEET_MOVE.to);
        await pointer.moveTo(box.x + box.width * from[0], box.y + box.height * from[1]);
        await drag(page, box, from, to);
        pointer.movedTo(box.x + box.width * to[0], box.y + box.height * to[1]);
        await page.waitForTimeout(1400);
        await leave(page);
        camera.reset(0.6);
        await page.waitForTimeout(1000);

        // "3번 지워 줘": 3번 박스·번호와 목록 3번째 줄을 지우고 4번을 3번으로 당긴다
        const read = await mcp.tool("read_note", { id: noteId });
        const imageId = /img_[0-9A-Za-z_-]+/.exec(read)?.[0];
        if (imageId === undefined) throw new Error("노트에 그림 ID 가 없다");
        const third = text.steps[2];
        const item = new RegExp(`<li>(?:(?!</li>).)*${third.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:(?!</li>).)*</li>`).exec(read)?.[0];
        if (item === undefined) throw new Error("노트에 3번 설명이 없다");
        terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
        camera.focus(terminalRegion, 0.8);
        await page.waitForTimeout(900);
        await terminal.type(text.remove.request, 80);
        await page.waitForTimeout(500);
        await terminal.submit();
        await terminal.thinking(text.marking);
        await page.waitForTimeout(1000);
        const edited = await mcp.tool("edit_image_marks", { image: imageId, remove: ["box3", "n3"], update: [{ target: "n4", number: 3 }] });
        await terminal.tool("edit_image_marks", 'remove: ["box3", "n3"], update: n4 → 3', firstLine(edited));
        await page.waitForTimeout(600);
        const listEdited = await mcp.tool("edit_note", { id: noteId, edits: [{ old_text: item, new_text: "" }] });
        await terminal.tool("edit_note", `old_text: "<li>${third.slice(0, 12)}…"`, firstLine(listEdited));
        await page.waitForTimeout(500);
        await terminal.say(text.remove.reply);
        await page.waitForTimeout(1600);
        await terminal.close();
      } finally {
        await mcp.close();
        await rm(downloads, { recursive: true, force: true });
      }
      // 화면 송출은 바뀐 화면만 보낸다. 터미널이 사라진 화면을 받도록 포인터를 옮긴다
      await pointer.moveTo(900, 640);
      await focusOnAll(camera, editorBody(page).locator("figure, ol"), 16, 0.9);
      await page.waitForTimeout(3000);
      camera.reset(0.8);
      await page.waitForTimeout(800);
    },
  };
}
