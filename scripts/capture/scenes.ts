import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { layoutOf, noteFileNameOf } from "../../src/main/vault/layout.js";
import { createVersionStore, type VersionAuthor } from "../../src/main/vault/versions.js";
import { diagramEditorText } from "../../src/renderer/diagram/messages/index.js";
import { diagramText } from "../../src/shared/diagram/messages/index.js";
import type { Locale } from "../../src/shared/i18n/index.js";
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
import { chooseTool, click, clickTool, drag, imageBox, imageEditorDialog, leave, openImageEditor, settled } from "../../tests/e2e/image-editor-kit.js";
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

    // 연결 도구로 '기본값 쓰기' 에서 '설정 파일 읽기' 로 화살표를 긋는다. 다시 그리기가 끝나 자리가 멈춘 뒤에 잰다
    await pointer.click(dialog.getByRole("button", { name: text.connect, exact: true }));
    await page.waitForTimeout(400);
    const settled = async (label: string) => {
      let last = "";
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const box = await shape(label).boundingBox({ timeout: 2000 });
        const now = JSON.stringify(box);
        if (box !== null && now === last) return box;
        last = now;
        await page.waitForTimeout(150);
      }
      throw new Error(`도형이 멈추지 않는다: ${label}`);
    };
    const from = await settled(edit.accent);
    const to = await settled(edit.rename.to);
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    await pointer.moveTo(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 24 });
    pointer.movedTo(end.x, end.y);
    await page.mouse.up();
    await expect(dialog.getByRole("button", { name: text.undo })).toBeEnabled();
    await page.waitForTimeout(1500);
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

/** / 메뉴의 다이어그램 종류 고르기에서 그 종류를 넣는다. 편집 화면이 열린다 */
async function insertDiagramKind(page: Page, language: Locale, pointer: Session["pointer"], kind: string): Promise<Locator> {
  const text = diagramEditorText.in(language);
  await typeSlowly(page, `/${SCENE_TEXT[language].blockQuery.diagram}`);
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  const picker = page.getByRole("dialog", { name: text.diagramType });
  await picker.waitFor();
  await page.waitForTimeout(700);
  await pointer.click(picker.getByRole("button", { name: new RegExp(kind) }).first());
  const dialog = page.getByRole("dialog", { name: text.editDiagram });
  await dialog.waitFor();
  return dialog;
}

/** 다이어그램 그림 위에서 막 열린 글자 칸(또는 두 번 눌러 연 칸)의 글을 바꾼다 */
async function retypeLabel(page: Page, words: string): Promise<void> {
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.isContentEditable === true)).toBe(true);
  await page.keyboard.press("ControlOrMeta+A");
  for (const character of Array.from(words)) {
    await page.keyboard.insertText(character);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(250);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
}

/** 시퀀스: 참여자 이름과 메시지를 고치고, 참여자를 넣고, 생명선 + 를 끌어 메시지를 잇고, 번호를 붙인다 */
export const sequenceScene: Scene = closeUp({
  prepare: blankNote((text) => text.sequence.title),
  async act({ page, language, camera, pointer }) {
    const text = SCENE_TEXT[language].sequence;
    const editor = diagramEditorText.in(language);
    const sample = diagramText.in(language);
    const dialog = await insertDiagramKind(page, language, pointer, diagramText.in(language).sequenceName);
    const label = (words: string) => dialog.getByText(words, { exact: true }).first();
    await expect(label(sample.sampleRequest)).toBeVisible();
    await page.waitForTimeout(600);
    const picture = dialog.locator("svg:has(line.actor-line)").first();
    await focusOn(camera, picture, 80, 0.8);
    await page.waitForTimeout(800);
    const rename = async (from: string, to: string) => {
      await pointer.dblclick(label(from));
      await retypeLabel(page, to);
      await expect(label(to)).toBeVisible();
    };

    await rename("A", text.participants[0]);
    await rename("B", text.participants[1]);
    await rename(sample.sampleRequest, text.messages[0]);
    await rename(sample.sampleResponse, text.messages[1]);

    // 참여자를 넣으면 이름 칸이 열린다
    await pointer.click(dialog.getByRole("button", { name: editor.insertItem(editor.participant) }));
    await page.waitForTimeout(600);
    const opened = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.isContentEditable === true);
    if (!opened) await pointer.dblclick(label(editor.newParticipant));
    await retypeLabel(page, text.participants[2]);
    await expect(label(text.participants[2])).toBeVisible();
    await focusOn(camera, picture, 80, 0.8);
    await page.waitForTimeout(700);

    // 센서 노드 생명선의 맨 아래 + 를 서버 생명선으로 끈다. 새 메시지의 글 칸이 열린다
    const sensorLine = await label(text.participants[1]).boundingBox();
    const serverLine = await label(text.participants[2]).boundingBox();
    const last = await label(text.messages[1]).boundingBox();
    if (sensorLine === null || serverLine === null || last === null) throw new Error("생명선이 보이지 않는다");
    const hoverAt = { x: sensorLine.x + sensorLine.width / 2, y: last.y + last.height + 40 };
    await pointer.moveTo(hoverAt.x, hoverAt.y);
    await page.mouse.move(hoverAt.x, hoverAt.y);
    const plus = dialog.locator(".mw-lifeline-plus").last();
    await expect(plus).toBeVisible();
    const plusBox = await plus.boundingBox();
    if (plusBox === null) throw new Error("+ 가 보이지 않는다");
    const from = { x: plusBox.x + plusBox.width / 2, y: plusBox.y + plusBox.height / 2 };
    const to = { x: serverLine.x + serverLine.width / 2, y: from.y };
    await pointer.moveTo(from.x, from.y);
    await page.mouse.move(from.x, from.y);
    await page.waitForTimeout(400);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 24 });
    await page.waitForTimeout(300);
    await page.mouse.up();
    pointer.movedTo(to.x, to.y);
    await retypeLabel(page, text.messages[2]);
    await expect(label(text.messages[2])).toBeVisible();

    await pointer.click(dialog.getByRole("button", { name: editor.numberMessages }));
    await page.waitForTimeout(1400);
    await pointer.click(dialog.getByRole("button", { name: new RegExp(editor.done) }));
    await expect(dialog).toHaveCount(0);
    camera.reset(0.6);
    await page.waitForTimeout(600);
    await focusOn(camera, editorBody(page).locator("figure[data-diagram]").first(), 24, 0.9);
    await page.waitForTimeout(2000);
  },
});

/** 패킷: 필드를 눌러 필드 창에서 크기를 바꾸고, 뒤에 필드를 넣어 이름을 치고, Alt+↓ 로 옮긴다. 자리 번호는 앱이 다시 매긴다 */
export const packetScene: Scene = closeUp({
  prepare: blankNote((text) => text.packet.title),
  async act({ page, language, camera, pointer }) {
    const text = SCENE_TEXT[language].packet;
    const editor = diagramEditorText.in(language);
    const dialog = await insertDiagramKind(page, language, pointer, diagramText.in(language).packetName);
    const blocks = dialog.locator(".diagram-canvas rect.packetBlock[data-mw-entity]");
    await expect(blocks.nth(1)).toBeVisible();
    const picture = dialog.locator(".diagram-canvas svg").first();
    await page.waitForTimeout(600);
    await focusOn(camera, picture, 120, 0.8);
    await page.waitForTimeout(900);

    // 칸 위에 이름 글자가 덮여 있어 칸 가운데 자리를 누른다
    const block = await blocks.nth(1).boundingBox();
    if (block === null) throw new Error("필드 칸이 보이지 않는다");
    await pointer.moveTo(block.x + block.width / 2, block.y + block.height / 2);
    await page.mouse.click(block.x + block.width / 2, block.y + block.height / 2);
    const panel = dialog.getByRole("group", { name: editor.field });
    const name = panel.getByRole("textbox", { name: editor.fieldName });
    await expect(name).toBeVisible();
    await page.waitForTimeout(700);
    const size = panel.getByRole("spinbutton", { name: editor.fieldSize });
    await pointer.click(size);
    await page.keyboard.press("ControlOrMeta+A");
    await typeSlowly(page, text.size);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);

    await pointer.click(panel.getByRole("button", { name: editor.insertFieldAfter }));
    await expect(name).toHaveValue(editor.newField);
    await page.waitForTimeout(500);
    await pointer.click(name);
    await page.keyboard.press("ControlOrMeta+A");
    for (const character of Array.from(text.newField)) {
      await page.keyboard.insertText(character);
      await page.waitForTimeout(90);
    }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(1400);

    await pointer.click(dialog.getByRole("button", { name: new RegExp(editor.done) }));
    await expect(dialog).toHaveCount(0);
    camera.reset(0.6);
    await page.waitForTimeout(600);
    await focusOn(camera, editorBody(page).locator("figure[data-diagram]").first(), 24, 0.9);
    await page.waitForTimeout(2000);
  },
});

/** 레지스터: 폭을 16비트로 늘리고, 새 자리의 비트를 끌어 필드를 만들어 이름을 치고, 접근을 고른다 */
export const registerScene: Scene = closeUp({
  prepare: blankNote((text) => text.register.title),
  async act({ page, language, camera, pointer }) {
    const text = SCENE_TEXT[language].register;
    const editor = diagramEditorText.in(language);
    const dialog = await insertDiagramKind(page, language, pointer, diagramText.in(language).registerName);
    const bit = (n: number) => dialog.locator(`rect.register-bit[data-bit="${n}"]`);
    await expect.poll(async () => (await bit(1).boundingBox()) !== null).toBe(true);
    await page.waitForTimeout(800);
    camera.focus(await dialogRegion(dialog), 0.8);
    await page.waitForTimeout(900);

    await pointer.click(dialog.getByRole("button", { name: editor.registerWidth }));
    await page.waitForTimeout(500);
    await pointer.click(page.getByRole("option", { name: editor.widthBits(16) }));
    await expect(bit(15)).toHaveCount(1);
    await page.waitForTimeout(1200);

    // 새로 생긴 예약 비트를 끌어 필드를 만든다. 이름 칸에 바로 친다
    const [high, low] = text.bits;
    const from = await bit(high).boundingBox();
    const to = await bit(low).boundingBox();
    if (from === null || to === null) throw new Error("비트 칸이 보이지 않는다");
    const start = { x: from.x + from.width / 2, y: from.y + 10 };
    const end = { x: to.x + to.width / 2, y: to.y + 10 };
    await pointer.moveTo(start.x, start.y);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 16 });
    await page.mouse.up();
    pointer.movedTo(end.x, end.y);
    const panel = dialog.getByRole("group", { name: editor.field });
    const name = panel.getByRole("textbox", { name: editor.fieldName });
    await expect(name).toBeFocused();
    await page.waitForTimeout(400);
    await typeSlowly(page, text.newField);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    await pointer.click(panel.getByRole("button", { name: editor.access }));
    await page.waitForTimeout(500);
    await pointer.click(panel.getByRole("option", { name: text.access, exact: true }));
    await page.waitForTimeout(1600);

    await pointer.click(dialog.getByRole("button", { name: new RegExp(editor.done) }));
    await expect(dialog).toHaveCount(0);
    camera.reset(0.6);
    await page.waitForTimeout(600);
    await focusOn(camera, editorBody(page).locator("figure[data-diagram]").first(), 24, 0.9);
    await page.waitForTimeout(2000);
  },
});

/** 다이어그램 편집 화면 전체(그림과 코드 칸) */
async function dialogRegion(dialog: Locator): Promise<Region> {
  const box = await dialog.boundingBox();
  if (box === null) throw new Error("편집 화면이 보이지 않는다");
  return box;
}

/** 타이밍: 코드 칸에 신호 줄을 치면 파형이 그려지고, 신호 이름과 데이터 글자는 그림에서 두 번 눌러 고친다 */
export const timingScene: Scene = closeUp({
  prepare: blankNote((text) => text.timing.title),
  async act({ page, language, camera, pointer }) {
    const text = SCENE_TEXT[language].timing;
    const editor = diagramEditorText.in(language);
    const dialog = await insertDiagramKind(page, language, pointer, diagramText.in(language).timingName);
    const drawing = dialog.locator(".wavedrom-picture svg");
    await expect(drawing).toContainText(text.rename[0]);
    await page.waitForTimeout(800);
    camera.focus(await dialogRegion(dialog), 0.8);
    await page.waitForTimeout(900);

    // 코드 끝 ]} 줄 앞에 신호 줄을 친다
    const code = dialog.getByRole("textbox", { name: editor.waveDromCode });
    await pointer.click(code);
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Home");
    await page.waitForTimeout(400);
    await page.keyboard.type(text.newSignal, { delay: 45 });
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await page.waitForTimeout(1200);

    const retype = async ([from, to]: readonly [string, string]) => {
      const box = dialog.getByRole("textbox", { name: editor.editText });
      await pointer.dblclick(drawing.locator("text", { hasText: new RegExp(`^${from}$`) }).first());
      await expect(box).toHaveValue(from);
      await page.keyboard.press("ControlOrMeta+A");
      await typeSlowly(page, to);
      await page.keyboard.press("Enter");
      await expect(drawing).toContainText(to);
      await page.waitForTimeout(900);
    };
    await retype(text.rename);
    await retype(text.data);
    await page.waitForTimeout(600);

    await pointer.click(dialog.getByRole("button", { name: new RegExp(editor.done) }));
    await expect(dialog).toHaveCount(0);
    camera.reset(0.6);
    await page.waitForTimeout(600);
    await focusOn(camera, editorBody(page).locator("figure[data-diagram]").first(), 24, 0.9);
    await page.waitForTimeout(2000);
  },
});

/** 표 수식: 주소 열에 식을 넣어 16진수로 보이고, Ctrl+D 로 아래로 채우고, 끌어 고른 범위를 SUM 으로 더한 뒤 값을 고쳐 다시 계산한다 */
export const tableFormulaScene: Scene = closeUp({
  async prepare({ page, language }) {
    const text = SCENE_TEXT[language].tableFormula;
    const row = (cells: readonly string[], tag: string) => `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join("")}</tr>`;
    const body = [row(text.header, "th"), ...text.rows.map(([name, offset, size]) => row([name, offset, "", size], "td")), row([text.total, "", "", ""], "td")];
    const table = `<table><thead>${body[0]}</thead><tbody>${body.slice(1).join("")}</tbody></table><p></p>`;
    const title = JSON.stringify(text.title);
    await seed(page, `{ const n = (await v.createNote('', ${title})).result.note; const h = await v.readNote('', n.fileName); await v.saveNote('', n.fileName, h.replace('</h1>', '</h1>' + ${JSON.stringify(table)})); }`);
    await openNote(page, text.title);
    await page.waitForTimeout(600);
  },
  async act({ page, language, pointer }) {
    const text = SCENE_TEXT[language].tableFormula;
    const editor = editorText.in(language);
    const body = editorBody(page);
    const cell = (row: number, column: number) => body.locator("tr").nth(row - 1).locator("td, th").nth(column);
    const bar = page.getByRole("toolbar", { name: editor.cellFormatBar });
    const last = text.rows.length + 1;

    await pointer.click(cell(2, 2));
    await typeSlowly(page, "=0x40011000+B2");
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    await pointer.click(cell(2, 2), { button: "right" });
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");
    await pointer.click(bar.getByRole("button", { name: editor.hexadecimal, exact: true }));
    await expect(cell(2, 2)).toHaveText("0x40011000");
    await page.waitForTimeout(900);

    // 맨 위 칸부터 끝 칸까지 골라 아래로 채운다
    await pointer.click(cell(2, 2));
    await page.keyboard.down("Shift");
    await pointer.click(cell(last, 2));
    await page.keyboard.up("Shift");
    await page.waitForTimeout(400);
    await page.keyboard.press("ControlOrMeta+D");
    await pointer.click(cell(last + 1, 0));
    await expect(cell(last, 2)).toHaveText("0x4001100C");
    await page.waitForTimeout(1200);

    // 합계: 식을 쓰다 범위를 끌어 넣는다
    await pointer.click(cell(last + 1, 3));
    await typeSlowly(page, "=SUM(");
    const from = await cell(2, 3).boundingBox();
    const to = await cell(last, 3).boundingBox();
    if (from === null || to === null) throw new Error("칸이 보이지 않는다");
    await pointer.moveTo(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    await pointer.moveTo(to.x + 12, to.y + to.height / 2);
    await page.mouse.up();
    await typeSlowly(page, ")");
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await expect(cell(last + 1, 3)).toHaveText("16");
    await page.waitForTimeout(1000);
    // 칸을 고른 채 나와 뜬 칸 서식 막대를 닫는다
    await pointer.click(body.locator(":scope > p").last());
    await expect(bar).toBeHidden();

    // 값을 고치면 다시 계산한다
    await pointer.click(cell(last, 3));
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await typeSlowly(page, "8");
    await page.waitForTimeout(400);
    await pointer.click(body.locator(":scope > p").last());
    await expect(cell(last + 1, 3)).toHaveText("20");
    await page.waitForTimeout(1600);
  },
});

/** 트리에서 노트를 AI에게 숨기고, Claude Code 가 DevNote 도구로 찾아도 나오지 않는 것을 보인다. 앱에서는 그대로 연다 */
export const hideFromAiScene: Scene = {
  async prepare({ page, language, pointer }) {
    const text = SCENE_TEXT[language].hideFromAi;
    const inside = JSON.stringify(folderPath(text.folder));
    const notes = text.notes.map((title) => `await v.createNote(${inside}, ${JSON.stringify(title)});`).join(" ");
    await seed(page, `await v.createCategory('', ${JSON.stringify(text.folder)}); ${notes}`);
    await treeRow(page, text.folder).waitFor();
    await page.waitForTimeout(500);
    if (!(await treeRow(page, text.secret).isVisible())) await pointer.click(treeRow(page, text.folder));
    await treeRow(page, text.secret).waitFor();
    await pointer.moveTo(0, 0);
    await page.waitForTimeout(600);
  },
  async act({ page, vault, trash, language, camera, pointer }) {
    const text = SCENE_TEXT[language].hideFromAi;
    const tree = treeText.in(language);
    const secretRow = treeRow(page, text.secret);
    const folderRow = await treeRow(page, text.folder).boundingBox();
    const panel = await page.locator(".tree-panel").boundingBox();
    if (folderRow === null || panel === null) throw new Error("트리가 보이지 않는다");
    const treeRegion = { x: panel.x, y: folderRow.y - 60, width: panel.width + 260, height: folderRow.height * (text.notes.length + 4) + 60 };
    camera.focus(treeRegion, 0.9);
    await page.waitForTimeout(1000);

    await pointer.click(secretRow, { button: "right" });
    await page.waitForTimeout(700);
    await pointer.click(page.getByRole("menuitem", { name: tree.hideFromAi, exact: true }));
    await expect(secretRow.getByRole("img", { name: tree.aiHidden })).toBeVisible();
    await pointer.moveTo(treeRegion.x + treeRegion.width - 40, treeRegion.y + treeRegion.height - 20);
    await page.waitForTimeout(1800);

    const mcp = await McpDriver.start(vault, trash);
    try {
      const terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.terminalFolder });
      camera.focus({ x: TERMINAL_PLACEMENT.left, y: TERMINAL_PLACEMENT.top, width: TERMINAL_PLACEMENT.width, height: TERMINAL_PLACEMENT.height }, 0.9);
      await page.waitForTimeout(1100);
      await terminal.type(text.request, 65);
      await page.waitForTimeout(600);
      await terminal.submit();
      await terminal.thinking(text.thinking);
      await page.waitForTimeout(1200);
      const found = await mcp.tool("search_notes", { query: text.query });
      await terminal.tool("search_notes", `query: "${text.query}"`, firstLine(found));
      await page.waitForTimeout(900);
      await terminal.say(text.reply);
      await page.waitForTimeout(2600);
      await terminal.close();
    } finally {
      await mcp.close();
    }

    // 앱에서는 숨긴 노트를 평소처럼 연다
    camera.focus(treeRegion, 0.8);
    await page.waitForTimeout(900);
    await pointer.click(secretRow);
    await page.waitForTimeout(900);
    camera.reset(0.8);
    await page.waitForTimeout(2000);
  },
};

/** 트리에서 끌어 순서를 바꾸고, 폴더를 정렬하고, 여럿을 골라 옮긴 뒤 Ctrl+Z 로 되돌린다 */
export const organizeNotesScene: Scene = {
  async prepare({ page, language, pointer }) {
    const text = SCENE_TEXT[language].organize;
    const folder = JSON.stringify(text.folder);
    const inside = JSON.stringify(`${folderPath(text.folder)}`);
    const notes = text.notes.map((title) => `await v.createNote(${inside}, ${JSON.stringify(title)});`).join(" ");
    await seed(page, `await v.createCategory('', ${folder}); await v.createCategory(${inside}, ${JSON.stringify(text.reference)}); ${notes}`);
    await treeRow(page, text.folder).waitFor();
    await page.waitForTimeout(500);
    if (!(await treeRow(page, text.first).isVisible())) await pointer.click(treeRow(page, text.folder));
    await treeRow(page, text.first).waitFor();
    await pointer.moveTo(0, 0);
    await page.waitForTimeout(600);
  },
  async act({ page, language, camera, pointer }) {
    const text = SCENE_TEXT[language].organize;
    const tree = treeText.in(language);
    const row = (title: string) => treeRow(page, title);
    const folderRow = await row(text.folder).boundingBox();
    const panel = await page.locator(".tree-panel").boundingBox();
    if (folderRow === null || panel === null) throw new Error("트리가 보이지 않는다");
    const rows = text.notes.length + 2;
    camera.focus({ x: panel.x, y: folderRow.y - 60, width: panel.width + 260, height: folderRow.height * (rows + 3) + 60 }, 0.9);
    await page.waitForTimeout(1000);

    // 줄을 끌어 다른 줄의 위(0.1)·가운데(0.5) 높이에 놓는다. 놓기 전에 놓일 자리 표시를 잠깐 보인다
    const dragRowTo = async (from: string, to: string, ratio: number) => {
      const source = await row(from).boundingBox();
      const target = await row(to).boundingBox();
      if (source === null || target === null) throw new Error(`행을 찾지 못했다: ${from} → ${to}`);
      const start = { x: source.x + 60, y: source.y + source.height / 2 };
      const end = { x: target.x + 60, y: target.y + target.height * ratio };
      await pointer.moveTo(start.x, start.y);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x + 10, start.y + 10, { steps: 4 });
      await page.mouse.move(end.x, end.y, { steps: 24 });
      await page.waitForTimeout(500);
      await page.mouse.up();
      pointer.movedTo(end.x, end.y);
      await page.waitForTimeout(900);
    };

    // 1. 끌어서 맨 위로
    await dragRowTo(text.first, text.notes[0] ?? "", 0.1);

    // 2. 폴더 우클릭 → 정렬 → 제목순
    await pointer.click(row(text.folder), { button: "right" });
    await page.waitForTimeout(500);
    await pointer.hover(page.getByRole("menuitem", { name: tree.sortMenu, exact: true }));
    await page.waitForTimeout(500);
    await pointer.click(page.getByRole("menuitem", { name: tree.sortTitleAscending, exact: true }));
    await expect(page.locator(".context-menu")).toHaveCount(0);
    await page.waitForTimeout(1200);

    // 3. 메모 둘을 골라 참고 폴더로 함께 옮긴다
    const [memoA, memoB] = text.memos;
    await pointer.click(row(memoA));
    await page.keyboard.down("ControlOrMeta");
    await pointer.click(row(memoB));
    await page.keyboard.up("ControlOrMeta");
    await page.waitForTimeout(600);
    await dragRowTo(memoB, text.reference, 0.5);
    await expect(row(memoA)).toHaveAttribute("aria-level", "3");
    await page.waitForTimeout(800);

    // 4. Ctrl+Z 로 되돌린다
    await page.locator("[role=tree]").focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(row(memoA)).toHaveAttribute("aria-level", "2");
    camera.reset(0.8);
    await page.waitForTimeout(2200);
  },
};

/** 캔버스 장면의 자리(캔버스 px, 1600×900). 붙이는 보드 그림(520×380)은 가운데(540~1060, 260~640)에 들어온다 */
const CANVAS_PLAN = {
  /** 그림을 왼쪽으로 옮긴다(160~680, 210~590) */
  picture: [[800, 450], [420, 400]],
  sensor: [[1000, 150], [1300, 260]],
  /** Ctrl 을 누른 채 센서를 아래로 끌어 복사한다(340~450) */
  copy: [[1030, 175], [1030, 365]],
  radio: [[1000, 560], [1300, 670]],
  battery: [[600, 700], [880, 820]],
  /** 그림 오른쪽 변에서 센서 둘과 무선 모듈로 가는 꺾인 선 */
  links: [[[672, 330], [1008, 205]], [[672, 400], [1008, 395]], [[672, 470], [1008, 615]]],
  /** 배터리에서 그림 아래 변으로 가는 곡선과 노란 조절점을 끌 거리 */
  power: [[608, 760], [300, 582]],
  bend: [-40, 70],
  /** 센서 둘을 묶어 오른쪽으로 옮긴다 */
  group: [[1040, 240], [1040, 430]],
  groupMove: 90,
} as const;

/** / 메뉴로 캔버스를 넣고 보드 그림을 붙여 배경을 지운 뒤, 채운 도형·복사·꺾인 선·곡선·묶기로 블록도를 그린다. 옮기면 선이 따라온다 */
export function canvasScene(board: Buffer): Scene {
  return closeUp({
    prepare: blankNote((text) => text.canvas.title),
    async act({ page, language, camera, pointer }) {
      const text = SCENE_TEXT[language].canvas;
      const editorText = imageEditorText.in(language);
      const color = sceneText.in(language).paletteColorName;
      await typeSlowly(page, `/${SCENE_TEXT[language].blockQuery.canvas}`);
      await page.waitForTimeout(500);
      await page.keyboard.press("Enter");
      await page.locator(".image-stage .excalidraw canvas").first().waitFor();
      const dialog = await imageEditorDialog(page);
      await expect(dialog).toBeFocused();
      const box = await imageBox(page, [1600, 900]);
      const panel = page.locator(".image-tool-panel");
      const panelBox = await panel.boundingBox();
      const rail = await dialog.getByRole("button", { name: `${editorText.toolName("rect")} (R)` }).boundingBox();
      if (panelBox === null || rail === null) throw new Error("편집 화면이 보이지 않는다");
      const left = Math.min(box.x, rail.x) - 24;
      const top = Math.min(box.y, panelBox.y) - 24;
      camera.focus({ x: left, y: top, width: panelBox.x + panelBox.width - left, height: box.y + box.height + 24 - top }, 0.8);
      await page.waitForTimeout(800);

      const ratio = ([x, y]: readonly [number, number]): [number, number] => [x / 1600, y / 900];
      const spot = (at: readonly [number, number]) => ({ x: box.x + (box.width * at[0]) / 1600, y: box.y + (box.height * at[1]) / 900 });
      const dragOn = async (from: readonly [number, number], to: readonly [number, number]) => {
        await pointer.moveTo(spot(from).x, spot(from).y);
        await drag(page, box, ratio(from), ratio(to));
        pointer.movedTo(spot(to).x, spot(to).y);
      };
      const clickOn = async (at: readonly [number, number]) => {
        await pointer.moveTo(spot(at).x, spot(at).y);
        await click(page, box, ratio(at));
      };
      // 도구는 막대 단추로 고른다. 그린 것을 고른 채 친 글자는 그 안에 들어가므로 키로 고르지 않는다
      const useTool = async (id: "rect" | "ellipse" | "arrow" | "select", key: string) => {
        const button = dialog.getByRole("button", { name: `${editorText.toolName(id)} (${key})` });
        await pointer.click(button);
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await page.waitForTimeout(200);
      };
      const pick = async (group: string, name: string) => {
        await pointer.click(panel.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }));
        await page.waitForTimeout(250);
      };
      // 도형 글은 두 번 눌러 글쓰기에 들어가 친다. 있던 글은 모두 골라 바꾼다
      const label = async (shape: readonly [readonly [number, number], readonly [number, number]], words: string) => {
        const center: [number, number] = [(shape[0][0] + shape[1][0]) / 2, (shape[0][1] + shape[1][1]) / 2];
        await pointer.moveTo(spot(center).x, spot(center).y);
        await page.mouse.dblclick(spot(center).x, spot(center).y);
        await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.type(words, { delay: 80 });
        await page.keyboard.press("Escape");
        await settled(page);
        await page.waitForTimeout(300);
      };
      const write = async (label: string) => {
        await page.waitForTimeout(200);
        await page.keyboard.type(label, { delay: 80 });
        await page.keyboard.press("Escape");
        await settled(page);
        await page.waitForTimeout(300);
      };

      // 보드 그림을 넣고 바탕을 지운다
      const chooser = page.waitForEvent("filechooser");
      await pointer.click(dialog.getByRole("button", { name: `${editorText.insertPicture} (I)` }));
      await (await chooser).setFiles({ name: "board.png", mimeType: "image/png", buffer: board });
      const removeBackground = panel.getByRole("button", { name: editorText.removeBackground, exact: true });
      await removeBackground.waitFor();
      await page.waitForTimeout(700);
      await pointer.click(removeBackground);
      const tolerance = panel.getByRole("slider", { name: editorText.backgroundTolerance });
      await tolerance.waitFor();
      // 배경 지우기를 켜면 바탕이 바로 지워진다. 지운 곳을 누르면 되살아나므로 누르지 않고 적용한다
      await page.waitForTimeout(1400);
      await pointer.click(panel.getByRole("button", { name: new RegExp(editorText.apply) }));
      await expect(tolerance).toBeHidden();
      await page.waitForTimeout(400);
      await dragOn(CANVAS_PLAN.picture[0], CANVAS_PLAN.picture[1]);
      await page.waitForTimeout(400);

      // 둥근 모서리에 채운 도형. 센서 하나를 그리고 Ctrl 끌기로 복사해 이름만 바꾼다
      await useTool("rect", "R");
      await pick(editorText.strokeColor, color("blue"));
      await pick(editorText.fill, editorText.fillSolid);
      await pick(editorText.fillColor, color("lightBlue"));
      await pick(editorText.corners, editorText.cornerRound);
      await dragOn(CANVAS_PLAN.sensor[0], CANVAS_PLAN.sensor[1]);
      await label(CANVAS_PLAN.sensor, text.temperature);
      await useTool("select", "V");
      await pointer.moveTo(spot(CANVAS_PLAN.copy[0]).x, spot(CANVAS_PLAN.copy[0]).y);
      await page.keyboard.down("ControlOrMeta");
      await drag(page, box, ratio(CANVAS_PLAN.copy[0]), ratio(CANVAS_PLAN.copy[1]));
      await page.keyboard.up("ControlOrMeta");
      pointer.movedTo(spot(CANVAS_PLAN.copy[1]).x, spot(CANVAS_PLAN.copy[1]).y);
      const shift = CANVAS_PLAN.copy[1][1] - CANVAS_PLAN.copy[0][1];
      const [[sx, sy], [ex, ey]] = CANVAS_PLAN.sensor;
      await label([[sx, sy + shift], [ex, ey + shift]], text.humidity);
      await useTool("rect", "R");
      await pick(editorText.strokeColor, color("green"));
      await pick(editorText.fillColor, color("lightGreen"));
      await dragOn(CANVAS_PLAN.radio[0], CANVAS_PLAN.radio[1]);
      await label(CANVAS_PLAN.radio, text.radio);
      await useTool("ellipse", "O");
      await pick(editorText.strokeColor, color("orange"));
      await pick(editorText.fillColor, color("lightOrange"));
      await dragOn(CANVAS_PLAN.battery[0], CANVAS_PLAN.battery[1]);
      await label(CANVAS_PLAN.battery, text.battery);

      // 그림 변에서 꺾인 선으로 잇는다. 선마다 도구를 다시 골라 방금 그린 선이 바뀌지 않게 한다
      const [i2cA, i2cB, uart] = CANVAS_PLAN.links;
      await useTool("arrow", "A");
      await pick(editorText.connectorKind, editorText.kindElbow);
      await pick(editorText.strokeColor, color("blue"));
      await dragOn(i2cA[0], i2cA[1]);
      await write(text.bus);
      await useTool("arrow", "A");
      await dragOn(i2cB[0], i2cB[1]);
      await write(text.bus);
      await useTool("arrow", "A");
      await pick(editorText.strokeColor, color("green"));
      await dragOn(uart[0], uart[1]);
      await write(text.serial);
      // 전원은 곡선. 노란 조절점을 끌어 휘는 정도를 고친다
      await useTool("arrow", "A");
      await pick(editorText.connectorKind, editorText.kindCurved);
      await pick(editorText.strokeColor, color("red"));
      await dragOn(CANVAS_PLAN.power[0], CANVAS_PLAN.power[1]);
      const handle = await dialog.getByRole("slider", { name: editorText.curveHandle }).boundingBox();
      if (handle === null) throw new Error("곡선 조절점이 없다");
      const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
      const to = { x: from.x + (box.width * CANVAS_PLAN.bend[0]) / 1600, y: from.y + (box.height * CANVAS_PLAN.bend[1]) / 900 };
      await pointer.moveTo(from.x, from.y);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 10 });
      await page.mouse.up();
      await settled(page);
      pointer.movedTo(to.x, to.y);
      await write(text.power);

      // 센서 둘을 묶어 옮기면 선이 따라온다
      await useTool("select", "V");
      await clickOn(CANVAS_PLAN.group[0]);
      await page.keyboard.down("ControlOrMeta");
      await clickOn(CANVAS_PLAN.group[1]);
      await page.keyboard.up("ControlOrMeta");
      await page.waitForTimeout(300);
      await page.keyboard.press("ControlOrMeta+g");
      await settled(page);
      await page.waitForTimeout(500);
      const [gx, gy] = CANVAS_PLAN.group[0];
      await dragOn([gx, gy], [gx + CANVAS_PLAN.groupMove, gy]);
      await page.waitForTimeout(900);

      // 고른 것을 풀고 캔버스를 내용에 맞춘다
      await page.keyboard.press("Escape");
      await settled(page);
      await pointer.click(panel.getByRole("button", { name: editorText.fitToContent }));
      await page.waitForTimeout(1600);
      await leave(page);
      camera.reset(0.6);
      await page.waitForTimeout(600);
      await focusOn(camera, editorBody(page).locator("figure img").first(), 24, 0.9);
      await page.waitForTimeout(2200);
    },
  });
}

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

/** 버전 기록 장면의 판마다 주체와 몇 시간 전인지. 본문은 scene-text 의 versions 와 같은 차례다 */
const HISTORY_AUTHORS: readonly { author: VersionAuthor; hoursAgo: number }[] = [
  { author: "user", hoursAgo: 50 },
  { author: "ai", hoursAgo: 48 },
  { author: "user", hoursAgo: 26 },
  { author: "ai", hoursAgo: 3 },
];

/** AI 판과 사람 판을 차례로 골라 바뀐 곳(지운 것·더한 것·고친 것)을 보고, 실수로 지운 절이 있는 판으로 되돌린다 */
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
    const versions = createVersionStore(layoutOf(vault));
    for (const [index, { author, hoursAgo }] of HISTORY_AUTHORS.entries()) {
      await versions.snapshot(note.id, withBody(text.versions[index] ?? ""), author, new Date(Date.now() - hoursAgo * 3_600_000).toISOString());
    }
    await page.evaluate(
      async ([category, fileName, next]) => window.devnote.vault.saveNote(category, fileName, next),
      [folder, note.fileName, withBody(text.current)] as const,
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
    await focusOn(camera, dialog, 12, 0.6);
    // 지금 상태: 사람이 지운 절이 분홍으로 보인다
    await page.waitForTimeout(1500);
    // 목록은 지금 상태 다음에 최근 판부터: AI → 사람 → AI
    for (const index of [1, 2, 3]) {
      await pointer.click(dialog.locator(".history-version").nth(index));
      await page.waitForTimeout(1500);
    }
    await pointer.click(dialog.locator(".history-version").nth(1));
    await page.waitForTimeout(700);
    await pointer.click(dialog.getByRole("button", { name: history.restoreButton }));
    await expect(dialog).toHaveCount(0);
    camera.reset(0.8);
    // 지웠던 해결 절이 돌아온다
    await expect(editorBody(page)).toContainText("SystemClock_Config");
    await page.waitForTimeout(1500);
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

      await clickTool(page, "r");
      await pick(text.strokeColor, color("red"));
      await pick(text.fill, text.fillTranslucent);
      await dragOn(plan.box[0], plan.box[1]);
      await page.waitForTimeout(500);

      await clickTool(page, "t");
      await clickOn(plan.note.at);
      await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
      await page.keyboard.type(SCENE_TEXT[language].annotate.note, { delay: 90 });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await pick(text.background, color("lightYellow"));
      await pick(text.border, color("orange"));

      await clickTool(page, "a");
      await pick(text.strokeColor, color("orange"));
      await dragOn(plan.note.arrow[0], plan.note.arrow[1]);
      await page.waitForTimeout(500);

      await clickTool(page, "n");
      await pick(text.numberBackground, color("blue"));
      for (const at of plan.numbers) {
        await clickOn(at);
        await page.waitForTimeout(350);
      }

      await clickTool(page, "h");
      await dragOn(plan.highlight[0], plan.highlight[1]);
      await page.waitForTimeout(400);

      await clickTool(page, "m");
      await dragOn(plan.mosaic[0], plan.mosaic[1]);
      await page.waitForTimeout(900);

      await clickTool(page, "v");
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

/** AI 장면에서 치기·생각하기를 빨리 돌리는 배수 */
const AI_FAST_FORWARD = 4;
/** MCP 호출(노트 만들기·고치기)이 실제로 걸리는 시간을 넘기는 배속. 몇 초 걸려도 영상에서는 순간으로 지나간다 */
const MCP_CALL_FAST_FORWARD = 16;

/** AI 아키텍처 장면의 캔버스 크기(px). 노트 폭(720)과 같아 글자 크기가 그대로 보인다 */
const ARCHITECTURE_CANVAS = [720, 640] as const;
/** 사람이 끌어 옮기는 블록(디스플레이)의 가운데: AI 가 둔 자리와 옮길 자리(캔버스 px) */
const ARCHITECTURE_MOVE = { from: [630, 205], to: [630, 155] } as const;
/** 블록 색(테두리, 채움). 전원 빨강·센서 주황·MCU 파랑·무선 초록·서버 보라·묶음 회색 */
const BLOCK_COLORS = {
  power: ["#e03131", "#fff5f5"],
  sensor: ["#e8590c", "#fff4e6"],
  mcu: ["#1971c2", "#e7f5ff"],
  radio: ["#2f9e44", "#ebfbee"],
  server: ["#7048e8", "#f3f0ff"],
  frame: ["#495057", "#f8f9fa"],
} as const;

/** AI 가 그리는 아키텍처 블록도의 표시. 각진 블록에 "이름·부품" 두 줄, 선마다 색과 신호 이름을 단다 */
function architectureMarks(text: SceneText["aiDiagram"]): readonly Readonly<Record<string, unknown>>[] {
  type Kind = keyof typeof BLOCK_COLORS;
  const group = (id: string, y: number, h: number, label: string) => ({
    id, type: "rect", x: 10, y, w: 700, h, color: BLOCK_COLORS.frame[0], width: 1.5, line: "dashed", rounded: true, label, valign: "top", size: 12, text_color: BLOCK_COLORS.frame[0],
  });
  const block = (id: string, kind: Kind, x: number, y: number, w: number, h: number, label: string, extra: Record<string, unknown> = {}) => ({
    id, type: "rect", x, y, w, h, color: BLOCK_COLORS[kind][0], width: 1.5, fill: "solid", fill_color: BLOCK_COLORS[kind][1], label, size: 12, text_color: "#212529", ...extra,
  });
  const arrow = (id: string, kind: Kind, from: unknown, to: unknown, label?: string, extra: Record<string, unknown> = {}) => ({
    id, type: "arrow", from, to, color: BLOCK_COLORS[kind][0], width: 1.5, ...(label === undefined ? {} : { label, size: 11, text_color: BLOCK_COLORS[kind][0] }), ...extra,
  });
  const sensorRows = [130, 186, 242, 298];
  const taskRows = [178, 236, 294];
  const mcu = { y: 120, h: 230 };
  return [
    group("board", 10, 420, text.groups.board),
    group("server", 460, 170, text.groups.server),
    block("usb", "power", 30, 40, 120, 46, text.power.usb),
    block("charger", "power", 200, 40, 130, 46, text.power.charger),
    block("battery", "power", 380, 40, 140, 46, text.power.battery),
    block("regulator", "power", 570, 40, 120, 46, text.power.regulator),
    ...text.sensors.map((label, index) => block(`sensor${index + 1}`, "sensor", 30, sensorRows[index] ?? 0, 130, 44, label)),
    block("mcu", "mcu", 240, mcu.y, 240, mcu.h, text.mcu, { valign: "top" }),
    ...text.tasks.map((label, index) => block(`task${index + 1}`, "mcu", 270, taskRows[index] ?? 0, 180, 32, label, { fill_color: "#ffffff" })),
    block("display", "mcu", 560, 180, 140, 50, text.display),
    block("radioModule", "radio", 560, 262, 140, 50, text.radioModule),
    block("collector", "server", 30, 510, 170, 50, text.collector),
    block("database", "server", 290, 510, 150, 50, text.database),
    block("web", "server", 520, 490, 170, 40, text.web),
    block("mobile", "server", 520, 560, 170, 40, text.mobile),
    arrow("vbus", "power", "usb", "charger", "VBUS"),
    arrow("vbat", "power", "charger", "battery", "VBAT"),
    arrow("supply", "power", "battery", "regulator"),
    arrow("rail", "power", { id: "regulator", side: "bottom" }, { id: "mcu", side: "top", at: 0.9 }, "3.3V", { kind: "elbow" }),
    ...sensorRows.map((row, index) => arrow(`bus${index + 1}`, "sensor", { id: `sensor${index + 1}`, side: "right" }, { id: "mcu", side: "left", at: (row + 22 - mcu.y) / mcu.h }, "I²C")),
    arrow("pipeline1", "mcu", "task1", "task2"),
    arrow("pipeline2", "mcu", "task2", "task3"),
    arrow("spi", "mcu", { id: "mcu", side: "right", at: 0.2 }, { id: "display", side: "left" }, "SPI", { kind: "elbow" }),
    arrow("uart", "radio", { id: "mcu", side: "right", at: (287 - mcu.y) / mcu.h }, { id: "radioModule", side: "left" }, "UART"),
    arrow("link", "radio", { id: "radioModule", side: "bottom" }, { id: "collector", side: "top" }, text.link, { kind: "elbow" }),
    arrow("store", "server", "collector", "database"),
    arrow("toWeb", "server", { id: "database", side: "right" }, { id: "web", side: "left" }, undefined, { kind: "elbow" }),
    arrow("toMobile", "server", { id: "database", side: "right" }, { id: "mobile", side: "left" }, undefined, { kind: "elbow" }),
  ];
}

/**
 * 저장소를 분석해 아키텍처를 그려 달라고 하면 AI 가 노트에 캔버스 블록도를 넣는다. 사람이 블록 하나를 끌어 옮기면
 * 연결선이 따라오고, 다시 "Wi-Fi 빼고 LoRa로" 를 부탁하면 그 블록과 연결선 이름만 바뀐다
 */
export const aiDiagramScene: Scene = {
  async act({ page, vault, trash, language, camera, pointer, timeline }) {
    const text = SCENE_TEXT[language].aiDiagram;
    const folder = folderPath(SAMPLE_CONTENT[language].folder);
    const terminalRegion = { x: TERMINAL_PLACEMENT.left, y: TERMINAL_PLACEMENT.top, width: TERMINAL_PLACEMENT.width, height: TERMINAL_PLACEMENT.height };
    const body = `<figure data-canvas="${ARCHITECTURE_CANVAS[0]}x${ARCHITECTURE_CANVAS[1]}" data-marks='${JSON.stringify(architectureMarks(text)).replace(/'/g, "&#39;")}'><figcaption>${text.caption}</figcaption></figure>`;
    const figure = editorBody(page).locator("figure img").first();

    const mcp = await McpDriver.start(vault, trash);
    try {
      let terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
      camera.focus(terminalRegion, 0.9);
      await page.waitForTimeout(1000);
      await timeline.fastForward(AI_FAST_FORWARD, () => terminal.type(text.request, 65));
      await page.waitForTimeout(400);
      await terminal.submit();
      await terminal.thinking(text.reading);
      await timeline.fastForward(AI_FAST_FORWARD, () => page.waitForTimeout(1600));
      const guide = await timeline.fastForward(MCP_CALL_FAST_FORWARD, () => mcp.tool("get_style_guide", { part: "images" }));
      await terminal.tool("get_style_guide", 'part: "images"', firstLine(guide));
      await terminal.thinking(text.drawing);
      await timeline.fastForward(AI_FAST_FORWARD, () => page.waitForTimeout(1600));
      const created = await timeline.fastForward(MCP_CALL_FAST_FORWARD, () => mcp.tool("create_note", { folder, title: text.title, body }));
      await terminal.tool("create_note", `title: "${text.title}", body: "<figure data-canvas=…"`, firstLine(created));
      const noteId = /n_[0-9a-f]+/.exec(created)?.[0];
      if (noteId === undefined) throw new Error(`만든 노트 ID 가 없다: ${created}`);
      await expect(treeRow(page, text.title)).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(500);
      await terminal.say(text.reply);
      await page.waitForTimeout(1500);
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
      const read = await timeline.fastForward(MCP_CALL_FAST_FORWARD, () => mcp.tool("read_note", { id: noteId }));
      const imageId = /img_[0-9A-Za-z_-]+/.exec(read)?.[0];
      if (imageId === undefined) throw new Error("노트에 캔버스 ID 가 없다");
      terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
      camera.focus(terminalRegion, 0.8);
      await page.waitForTimeout(900);
      await timeline.fastForward(AI_FAST_FORWARD, () => terminal.type(text.edit.request, 65));
      await page.waitForTimeout(400);
      await terminal.submit();
      await terminal.thinking(text.reading);
      await timeline.fastForward(AI_FAST_FORWARD, () => page.waitForTimeout(1600));
      const marks = await timeline.fastForward(MCP_CALL_FAST_FORWARD, () => mcp.tool("read_image_marks", { image: imageId }));
      await terminal.tool("read_image_marks", `image: "${imageId}"`, firstLine(marks));
      await page.waitForTimeout(800);
      const edited = await mcp.tool("edit_image_marks", {
        image: imageId,
        update: [
          { target: "radioModule", label: text.edit.radioModule },
          { target: "link", label: text.edit.link },
        ],
      });
      await terminal.tool("edit_image_marks", `update: radioModule, link → "${text.edit.link}"`, firstLine(edited));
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

/** AI 그림 표시 장면의 클럭 트리 그림 크기(px, 2배로 그린 그림) */
const CLOCK_TREE_SIZE = [2000, 1120] as const;
/** 쓰는 경로의 박스와 번호, 설정값 글자 */
const CLOCK_TREE_MARKS = (() => {
  // 박스 [x, y, w, h], 번호 자리 [x, y], 설정값 글자 [x, y, 글]. 글자와 번호는 그림 글자·선을 가리지 않는 빈 곳에 둔다
  const steps: { box: [number, number, number, number]; number: [number, number]; value?: [number, number, string] }[] = [
    { box: [52, 592, 316, 88], number: [52, 592], value: [120, 690, "8 MHz"] },
    { box: [604, 484, 108, 76], number: [604, 484], value: [620, 576, "÷1"] },
    { box: [740, 484, 132, 76], number: [740, 484], value: [744, 576, "×20\n= 160 MHz"] },
    { box: [924, 596, 108, 68], number: [924, 596], value: [924, 668, "÷2\n= 80 MHz"] },
    { box: [1168, 248, 72, 424], number: [1168, 672] },
    { box: [1332, 412, 184, 96], number: [1516, 412], value: [1340, 524, "÷1 = 80 MHz"] },
    { box: [1616, 616, 168, 188], number: [1616, 616], value: [1444, 700, "÷1\n= 80 MHz"] },
  ];
  return [
    ...steps.map(({ box: [x, y, w, h] }, index) => ({ id: `box${index + 1}`, type: "rect", x, y, w, h, color: "red", width: 2.5 })),
    ...steps.flatMap(({ value }, index) => (value === undefined ? [] : [{ id: `value${index + 1}`, type: "text", x: value[0], y: value[1], text: value[2], size: 10, color: "red", background: "white", border: null, align: "left" }])),
    ...steps.map(({ number: [x, y] }, index) => ({ id: `n${index + 1}`, type: "counter", x, y, number: index + 1, size: 9, color: "blue" })),
  ];
})();
/** 사람이 손대는 자리(그림 px): 반투명으로 채울 박스의 테두리, 메모 글자(선 위에서도 읽히게 배경을 넣는다), 화살표(글자 → /Q 블록) */
const CLOCK_TREE_TOUCH = { fillEdge: [1032, 640], memo: [700, 360], memoSizeSteps: 3, arrow: [[1046, 404], [1032, 548]] } as const;
/** AI 가 읽은 설정 코드. 노트 끝에 붙인다 */
const CLOCK_CONFIG_CODE = [
  "RCC_OscInitStruct.PLL.PLLSource = RCC_PLLSOURCE_HSE;",
  "RCC_OscInitStruct.PLL.PLLM = 1;",
  "RCC_OscInitStruct.PLL.PLLN = 20;",
  "RCC_OscInitStruct.PLL.PLLR = RCC_PLLR_DIV2;",
  "HAL_RCC_ClockConfig(&amp;RCC_ClkInitStruct, FLASH_LATENCY_4);",
].join("\n");

/**
 * 클럭 설정을 정리해 달라고만 하면 AI 가 코드를 읽고 클럭 트리 그림을 넣어, 쓰는 경로를 박스·번호·설정값으로 짚는다
 * (사람이 그림을 붙이거나 표시를 시키지 않는다). 사람은 박스 하나를 반투명으로 채우고 짧은 메모와 화살표를 더한다
 */
export function aiMarksScene(picture: Buffer): Scene {
  return {
    async act({ page, vault, trash, language, camera, pointer, timeline }) {
      const text = SCENE_TEXT[language].aiMarks;
      const folder = folderPath(SAMPLE_CONTENT[language].folder);
      const terminalRegion = { x: TERMINAL_PLACEMENT.left, y: TERMINAL_PLACEMENT.top, width: TERMINAL_PLACEMENT.width, height: TERMINAL_PLACEMENT.height };
      // AI 가 받아 둔 그림 파일. 노트에 넣을 때 앱이 Vault 로 복사한다
      const downloads = await mkdtemp(join(tmpdir(), "devnote-datasheet-"));
      const file = join(downloads, "stm32l4-clock-tree.png");
      await writeFile(file, picture);
      const list = `<ol>${text.steps.map((step) => `<li>${step}</li>`).join("")}</ol>`;
      const code = `<pre><code data-lang="c">${CLOCK_CONFIG_CODE}</code></pre>`;
      const body = `<figure data-src="${file}" data-marks='${JSON.stringify(CLOCK_TREE_MARKS)}'><figcaption>${text.caption}</figcaption></figure>${list}${code}`;
      const figure = editorBody(page).locator("figure img").first();

      const mcp = await McpDriver.start(vault, trash);
      try {
        const terminal = await Terminal.open(page, TERMINAL_PLACEMENT, { title: "Claude Code", folder: text.folder });
        camera.focus(terminalRegion, 0.9);
        await page.waitForTimeout(1000);
        await timeline.fastForward(AI_FAST_FORWARD, () => terminal.type(text.request, 45));
        await page.waitForTimeout(400);
        await terminal.submit();
        await terminal.thinking(text.finding);
        await timeline.fastForward(AI_FAST_FORWARD, () => page.waitForTimeout(1600));
        const guide = await timeline.fastForward(MCP_CALL_FAST_FORWARD, () => mcp.tool("get_style_guide", { part: "all" }));
        await terminal.tool("get_style_guide", 'part: "all"', firstLine(guide));
        await terminal.thinking(text.marking);
        await timeline.fastForward(AI_FAST_FORWARD, () => page.waitForTimeout(1600));
        const created = await timeline.fastForward(MCP_CALL_FAST_FORWARD, () => mcp.tool("create_note", { folder, title: text.title, body }));
        await terminal.tool("create_note", `title: "${text.title}", body: "<figure data-src=… data-marks=…"`, firstLine(created));
        await expect(treeRow(page, text.title)).toBeVisible({ timeout: 10_000 });
        await page.waitForTimeout(500);
        await terminal.say(text.reply);
        await page.waitForTimeout(1800);
        await terminal.close();

        camera.reset(0.8);
        await pointer.click(treeRow(page, text.title));
        await expect(page.locator(".note-title")).toHaveValue(text.title);
        await figure.waitFor();
        await focusOnAll(camera, editorBody(page).locator("figure, ol"), 16, 0.9);
        await page.waitForTimeout(2600);

        // 사람이 AI 표시에 손을 더한다: 박스 하나를 반투명으로 채우고, 짧은 메모와 화살표를 넣는다
        camera.reset(0.6);
        await pointer.dblclick(figure);
        await page.locator(".image-stage .excalidraw canvas").first().waitFor();
        await expect(await imageEditorDialog(page)).toBeFocused();
        const editorText = imageEditorText.in(language);
        const color = sceneText.in(language).paletteColorName;
        const box = await imageBox(page, [CLOCK_TREE_SIZE[0], CLOCK_TREE_SIZE[1]]);
        const panel = page.locator(".image-tool-panel");
        const panelBox = await panel.boundingBox();
        if (panelBox === null) throw new Error("설정 패널이 보이지 않는다");
        camera.focus({ x: box.x - 24, y: box.y - 24, width: panelBox.x + panelBox.width - box.x + 24, height: box.height + 48 }, 0.8);
        await page.waitForTimeout(800);
        const at = ([x, y]: readonly [number, number]): [number, number] => [x / CLOCK_TREE_SIZE[0], y / CLOCK_TREE_SIZE[1]];
        const spot = ([x, y]: [number, number]) => ({ x: box.x + box.width * x, y: box.y + box.height * y });
        const pick = async (group: string, name: string) => {
          await pointer.click(panel.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }));
          await page.waitForTimeout(300);
        };
        const fillEdge = at(CLOCK_TREE_TOUCH.fillEdge);
        await pointer.moveTo(spot(fillEdge).x, spot(fillEdge).y);
        await click(page, box, fillEdge);
        await pick(editorText.fill, editorText.fillTranslucent);
        await page.waitForTimeout(500);
        await clickTool(page, "t");
        // 그림 위 표시 글자만큼 작게 쓴다: 쓰기 전에 크기를 줄여 둔다
        const smaller = panel.getByRole("button", { name: editorText.decrease(editorText.fontSize), exact: true });
        for (let step = 0; step < CLOCK_TREE_TOUCH.memoSizeSteps; step++) {
          await pointer.click(smaller);
          await page.waitForTimeout(150);
        }
        const memoAt = at(CLOCK_TREE_TOUCH.memo);
        await pointer.moveTo(spot(memoAt).x, spot(memoAt).y);
        await click(page, box, memoAt);
        await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
        await page.keyboard.type(text.memo, { delay: 70 });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        await pick(editorText.textColor, color("orange"));
        await pick(editorText.background, color("lightYellow"));
        await clickTool(page, "a");
        await pick(editorText.strokeColor, color("orange"));
        const [arrowFrom, arrowTo] = [at(CLOCK_TREE_TOUCH.arrow[0]), at(CLOCK_TREE_TOUCH.arrow[1])];
        await pointer.moveTo(spot(arrowFrom).x, spot(arrowFrom).y);
        await drag(page, box, arrowFrom, arrowTo);
        pointer.movedTo(spot(arrowTo).x, spot(arrowTo).y);
        // 그린 선을 고른 채 친 글자는 선에 들어가므로 도구 막대로 고른다
        await clickTool(page, "v");
        await page.waitForTimeout(1200);
        await leave(page);
        camera.reset(0.6);
        await page.waitForTimeout(600);
      } finally {
        await mcp.close();
        await rm(downloads, { recursive: true, force: true });
      }
      await pointer.moveTo(900, 640);
      await focusOnAll(camera, editorBody(page).locator("figure, ol"), 16, 0.9);
      await page.waitForTimeout(2200);
      camera.reset(0.8);
      await page.waitForTimeout(800);
    },
  };
}
