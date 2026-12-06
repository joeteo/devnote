import type { Page } from "@playwright/test";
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
import { chooseTool, click, drag, imageBox, leave, openImageEditor } from "../../tests/e2e/image-editor-kit.js";
import { SAMPLE_CONTENT } from "../sample-vault/content/index.js";
import { fakeClaudeEnvironment } from "./fake-claude.js";
import type { Scene, Session } from "./recorder.js";
import { SCENE_TEXT, type SceneText } from "./scene-text/index.js";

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
  return async ({ page, language }) => {
    const { folder } = SAMPLE_CONTENT[language];
    const title = titleOf(SCENE_TEXT[language]);
    await seed(page, `await v.createNote(${JSON.stringify(folderPath(folder))}, ${JSON.stringify(title)});`);
    // 새로 고친 뒤 트리가 다 그려지면 폴더가 펼쳐져 있는지 본다
    await treeRow(page, folder).waitFor();
    await page.waitForTimeout(500);
    if (!(await treeRow(page, title).isVisible())) await treeRow(page, folder).click();
    await openNote(page, title);
    await editorBody(page).click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(600);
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

export const diagramScene: Scene = {
  async act({ page, language }) {
    const text = diagramEditorText.in(language);
    const diagram = editorBody(page).locator("figure[data-diagram]").first();
    await diagram.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await diagram.locator("svg").dblclick();
    const dialog = page.getByRole("dialog", { name: text.editDiagram });
    await dialog.waitFor();
    await page.waitForTimeout(900);
    await dialog.getByRole("button", { name: text.code }).click();
    const code = dialog.getByRole("textbox", { name: text.mermaidCode });
    await code.click();
    await code.press("ControlOrMeta+End");
    await page.waitForTimeout(500);
    for (const part of SCENE_TEXT[language].diagram.codeParts) {
      await code.pressSequentially(part, { delay: 70 });
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(900);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    if ((await dialog.count()) > 0) await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
  },
};

export const searchScene: Scene = {
  async act({ page, language }) {
    const { query, hits } = SCENE_TEXT[language].search;
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.waitForTimeout(500);
    await typeQuery(page, query, 350);
    await page.waitForTimeout(900);
    await page.getByText(hits[0], { exact: false }).first().click();
    await page.waitForTimeout(1200);
    await page.getByText(hits[1], { exact: false }).first().click();
    await page.waitForTimeout(900);
  },
};

export const slashMenuScene: Scene = {
  async act({ page, language }) {
    const text = SCENE_TEXT[language];
    const body = editorBody(page);
    await body.locator("h2").first().click();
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

export const imageEditorScene: Scene = {
  async act({ page, language }) {
    await editorBody(page).locator("figure img").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await openImageEditor(page);
    const size = await editorBody(page).locator("figure img").first().evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight] as [number, number]);
    const box = await imageBox(page, size);
    await page.waitForTimeout(500);
    await chooseTool(page, "a");
    await drag(page, box, [0.55, 0.62], [0.42, 0.34]);
    await page.waitForTimeout(400);
    await chooseTool(page, "t");
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.66);
    await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.type(SCENE_TEXT[language].imageEditor.note, { delay: 120 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    await leave(page);
  },
};

// README 장면

/** 설정 → MCP 에서 Claude Code 에 연결한다. 진짜 claude 대신 가짜 CLI 를 부른다 */
export const mcpConnectScene: Scene = {
  environment: fakeClaudeEnvironment,
  async act({ page, language }) {
    const text = shellText.in(language);
    await page.getByRole("button", { name: text.settings, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: text.settings });
    await dialog.waitFor();
    await page.waitForTimeout(900);
    await dialog.getByRole("button", { name: text.mcpSection, exact: true }).click();
    await expect(dialog.getByText(text.statusDisconnected)).toBeVisible();
    await page.waitForTimeout(1200);
    await dialog.getByRole("button", { name: text.connect, exact: true }).click();
    const dontAsk = page.getByRole("alertdialog").getByRole("button", { name: text.dontAskAgain });
    await expect(dontAsk).toBeFocused();
    await page.waitForTimeout(1500);
    await dontAsk.click();
    await expect(dialog.getByText(text.statusConnected, { exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
  },
};

// 사이트 기능 페이지 장면

export const markdownInputScene: Scene = {
  prepare: blankNote((text) => text.markdownInput.title),
  async act({ page, language }) {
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
};

export const markdownPasteScene: Scene = {
  prepare: blankNote((text) => text.markdownPaste.title),
  async act({ app, page, language }) {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), SCENE_TEXT[language].markdownPaste.markdown);
    await page.waitForTimeout(600);
    await page.keyboard.press("ControlOrMeta+v");
    await page.waitForTimeout(1500);
  },
};

export const tableScene: Scene = {
  prepare: blankNote((text) => text.table.title),
  async act({ page, language }) {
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
    await cells.nth(2).click();
    await page.keyboard.down("Shift");
    await cells.nth(5).click();
    await page.keyboard.up("Shift");
    await page.waitForTimeout(400);
    await cells.nth(2).click({ button: "right" });
    await page.waitForTimeout(500);
    await menu.getByRole("menuitem", { name: editor.mergeCells }).click();
    const merged = body.locator("td[rowspan='2']");
    await merged.click();
    await typeSlowly(page, text.table.mergedCell);
    for (const item of [editor.alignCenter, editor.alignMiddle, editor.cellBackgroundNamed(editor.colorName("yellow"))]) {
      await merged.click({ button: "right" });
      await page.waitForTimeout(500);
      await menu.getByRole("menuitemradio", { name: item }).click();
      await page.waitForTimeout(300);
    }
    const header = await body.locator("th").first().boundingBox();
    if (header === null) throw new Error("칸이 보이지 않는다");
    const edgeX = header.x + header.width - 1;
    const middleY = header.y + header.height / 2;
    await page.mouse.move(edgeX - 20, middleY);
    await page.mouse.move(edgeX, middleY, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(edgeX - 120, middleY, { steps: 15 });
    await page.mouse.up();
    await page.waitForTimeout(600);
  },
};

export const codeBlockScene: Scene = {
  prepare: blankNote((text) => text.codeBlock.title),
  async act({ page, language }) {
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
    await block.getByRole("button", { name: editor.codeLanguage }).click();
    await page.waitForTimeout(500);
    await page.keyboard.type("c", { delay: 150 });
    await page.waitForTimeout(400);
    await page.getByRole("option", { name: "C", exact: true }).click();
    await page.waitForTimeout(800);
    await block.hover();
    await page.waitForTimeout(400);
    await block.getByRole("button", { name: editor.copyCode }).click();
    await page.waitForTimeout(1000);
  },
};

export const mathScene: Scene = {
  prepare: blankNote((text) => text.math.title),
  async act({ page, language }) {
    const text = SCENE_TEXT[language].math;
    await typeSlowly(page, text.before);
    await typeSlowly(page, text.inline);
    await typeSlowly(page, text.after);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.block);
    await page.waitForTimeout(900);
    await editorBody(page).locator(".math-block").click();
    // 수식 입력칸의 이름은 언어와 관계없이 LaTeX 다
    const input = page.getByRole("textbox", { name: "LaTeX" });
    await input.press("End");
    await page.waitForTimeout(300);
    await input.pressSequentially(text.blockAppend, { delay: TYPE_DELAY });
    await page.waitForTimeout(500);
    await input.press("Enter");
    await page.waitForTimeout(600);
  },
};

export const calloutScene: Scene = {
  prepare: blankNote((text) => text.callout.title),
  async act({ page, language }) {
    const text = SCENE_TEXT[language];
    const slash = `/${text.blockQuery.callout}`;
    await typeSlowly(page, slash);
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await typeSlowly(page, text.callout.tip);
    const first = editorBody(page).locator(".callout").first();
    await first.getByRole("button", { name: editorText.in(language).calloutType }).click();
    await page.waitForTimeout(600);
    await page.getByRole("option", { name: renderText.in(language).calloutTip, exact: true }).click();
    await page.waitForTimeout(400);
    await first.click();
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
};

/** 글을 다 쓴 뒤 앞에서부터 글자 수로 골라 색을 입힌다. 색을 입힌 바로 뒤에 이어 치면 그 색이 따라온다 */
export const textFormatScene: Scene = {
  prepare: blankNote((text) => text.textFormat.title),
  async act({ page, language }) {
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
    await page.getByRole("button", { name: editor.subscript }).click();
    await typeSlowly(page, text.subscript);
    await page.getByRole("button", { name: editor.subscript }).click();
    await typeSlowly(page, text.middle);
    await page.keyboard.press("ControlOrMeta+Shift+Equal");
    await typeSlowly(page, text.superscript);
    await page.keyboard.press("ControlOrMeta+Shift+Equal");
    await typeSlowly(page, text.tail);
    await select(text.colored);
    await page.getByRole("button", { name: editor.textColor }).click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: editor.colorName("red"), exact: true }).click();
    await select(text.highlighted);
    await page.getByRole("button", { name: editor.highlight }).click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: editor.highlightNamed(editor.colorName("yellow")) }).click();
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
};

/** Ctrl+P 로 노트를 찾아 열고, Ctrl+Shift+P 로 명령을 찾아 콜아웃을 넣는다. 녹화 전에 폴더 둘에 노트를 채우고 둘러보기 노트를 연다 */
export const quickOpenScene: Scene = {
  async prepare({ page, language }) {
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
    if (!(await treeRow(page, sample.mainTitle).isVisible())) await treeRow(page, sample.folder).click();
    await openNote(page, sample.mainTitle);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(600);
  },
  async act({ page, language }) {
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

    await editorBody(page).click();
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
  async act({ page, vault, language }) {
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
    await link.hover();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await page.waitForTimeout(1800);
    await link.click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".note-title")).toHaveValue(linkedTitle);
    // 커서가 열린 노트의 링크 위에 남아 미리보기를 띄우지 않게 비킨다
    await page.mouse.move(700, 700, { steps: 8 });
    const backlinks = page.getByRole("region", { name: editor.backlinks });
    await expect(backlinks).toContainText(text.title);
    await page.waitForTimeout(1000);
    await backlinks.getByRole("button", { name: text.title }).hover();
    await page.waitForTimeout(800);
    await backlinks.getByRole("button", { name: text.title }).click();
    await page.waitForTimeout(1000);
  },
};

/** 쓴 판과 AI 가 원인을 정리한 판의 주체와 시각. 본문은 scene-text 에 있다 */
const HISTORY_VERSIONS: readonly { body: (text: SceneText["history"]) => string; author: VersionAuthor; hoursAgo: number }[] = [
  { body: (text) => text.userVersion, author: "user", hoursAgo: 26 },
  { body: (text) => text.aiVersion, author: "ai", hoursAgo: 23 },
];

/** 지난 판을 미리 보고 AI 가 정리한 판으로 되돌린다 */
export const historyScene: Scene = {
  /** 버전이 쌓인 노트를 만든다. 버전은 시간을 정해 남겨야 해서 앱의 버전 저장소에 직접 쓴다 */
  async prepare({ page, vault, language }) {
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
    for (const version of HISTORY_VERSIONS) {
      await versions.snapshot(note.id, withBody(version.body(text)), version.author, new Date(Date.now() - version.hoursAgo * 3_600_000).toISOString());
    }
    await page.evaluate(
      async ([category, fileName, next]) => window.devnote.vault.saveNote(category, fileName, next),
      [folder, note.fileName, withBody(text.current)] as const,
    );
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await openNote(page, text.title);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(600);
  },
  async act({ page, language }) {
    const { title } = SCENE_TEXT[language].history;
    const history = historyText.in(language);
    await treeRow(page, title).click({ button: "right" });
    await page.waitForTimeout(500);
    await page.getByRole("menuitem", { name: treeText.in(language).versionHistory }).click();
    const dialog = page.getByRole("dialog", { name: history.versionHistory });
    await dialog.waitFor();
    await page.waitForTimeout(1200);
    for (const index of [2, 1]) {
      await dialog.locator(".history-version").nth(index).click();
      await page.waitForTimeout(1400);
    }
    await dialog.getByRole("button", { name: history.restoreButton }).click();
    await expect(dialog).toHaveCount(0);
    // AI 가 정리한 판에만 있는 함수 이름
    await expect(editorBody(page)).toContainText("SystemClock_Config");
    await page.waitForTimeout(1500);
  },
};

/** 노트를 지우고 알림에서 되돌린 뒤, 다시 지워 휴지통 창에서 살린다. 우클릭으로 지워 연 노트는 그대로 둔다 */
export const trashScene: Scene = {
  async act({ page, language }) {
    const { linkedTitle } = SAMPLE_CONTENT[language];
    const tree = treeText.in(language);
    const history = historyText.in(language);
    const moveToTrash = async () => {
      await treeRow(page, linkedTitle).click({ button: "right" });
      await page.waitForTimeout(500);
      await page.getByRole("menuitem", { name: tree.trashMenu(1) }).click();
      await expect(treeRow(page, linkedTitle)).toHaveCount(0);
      await page.waitForTimeout(1200);
    };
    await moveToTrash();
    await statusBar(page).getByRole("button", { name: tree.undo }).click();
    await expect(treeRow(page, linkedTitle)).toBeVisible();
    await page.waitForTimeout(1200);
    await moveToTrash();
    await page.getByRole("button", { name: tree.trash, exact: true }).click();
    const trash = page.getByRole("dialog", { name: history.trash });
    await trash.waitFor();
    await page.waitForTimeout(1200);
    await trash.locator(".trash-entry", { hasText: linkedTitle }).getByRole("button", { name: history.restore }).click();
    await expect(treeRow(page, linkedTitle)).toBeVisible();
    await page.waitForTimeout(800);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
  },
};

/** 폴더째 PDF 로. 저장 창 대신 DEVNOTE_EXPORT_DIR 에 쓴다 */
export const exportScene: Scene = {
  async act({ page, language }) {
    const text = exportText.in(language);
    await treeRow(page, SAMPLE_CONTENT[language].folder).click({ button: "right" });
    await page.waitForTimeout(500);
    await page.getByRole("menuitem", { name: treeText.in(language).exportMenu }).click();
    const dialog = page.getByRole("dialog", { name: text.export });
    await dialog.waitFor();
    await page.waitForTimeout(900);
    await dialog.getByRole("button", { name: text.showIncludedNotes }).click();
    await page.waitForTimeout(1200);
    await dialog.getByRole("radio", { name: text.pdfName }).check();
    await page.waitForTimeout(900);
    await dialog.getByLabel(text.pdfToc).check();
    await page.waitForTimeout(900);
    await dialog.getByRole("button", { name: text.exportButton }).click();
    await expect(statusBar(page)).toContainText(messagePattern(text.exported), { timeout: 20000 });
    await page.waitForTimeout(1200);
  },
};

/** 그림 장면. 붙여 넣을 캡처(PNG)를 받아 새 노트에서 시작한다. 캡션은 그림 차례대로 scene-text 에 있다 */
export function figuresScene(images: readonly Buffer[]): Scene {
  return {
    prepare: blankNote((text) => text.figures.title),
    async act({ page, language }) {
      const { captions } = SCENE_TEXT[language].figures;
      const figures = editorBody(page).locator("figure[data-img]");
      for (const [index, png] of images.entries()) {
        await pastePng(page, png);
        await expect(figures).toHaveCount(index + 1);
        await page.waitForTimeout(500);
        await figures.nth(index).locator("img").click();
        await page.waitForTimeout(300);
        await page.keyboard.press("Enter");
        await typeSlowly(page, captions[index] ?? "");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(400);
      }
      const first = figures.first();
      await first.locator("img").click();
      const handle = first.locator(".figure-resize-handle.bottom-right");
      const grip = await handle.boundingBox();
      if (grip === null) throw new Error("크기 손잡이가 보이지 않는다");
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2 - 140, grip.y + grip.height / 2, { steps: 20 });
      await page.mouse.up();
      await page.waitForTimeout(700);
      await dropImageBeside(page, 1, 0, 0.9);
      await page.waitForTimeout(400);
      await page.mouse.click(5, 400);
      await page.waitForTimeout(800);
    },
  };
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
      await session.page.mouse.move(0, 0);
      await session.page.waitForTimeout(600);
    },
    async act({ page, language }) {
      const text = imageEditorText.in(language);
      const color = sceneText.in(language).paletteColorName;
      await openImageEditor(page);
      const box = await imageBox(page, [plan.size[0], plan.size[1]]);
      const panel = page.locator(".image-tool-panel");
      const pick = async (group: string, name: string) => {
        await panel.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }).click();
        await page.waitForTimeout(250);
      };
      await page.waitForTimeout(500);

      await chooseTool(page, "r");
      await pick(text.strokeColor, color("red"));
      await pick(text.fill, text.fillTranslucent);
      await drag(page, box, plan.box[0], plan.box[1]);
      await page.waitForTimeout(500);

      await chooseTool(page, "t");
      await click(page, box, plan.note.at);
      await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
      await page.keyboard.type(SCENE_TEXT[language].annotate.note, { delay: 90 });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await pick(text.background, color("lightYellow"));
      await pick(text.border, color("orange"));

      await chooseTool(page, "a");
      await pick(text.strokeColor, color("orange"));
      await drag(page, box, plan.note.arrow[0], plan.note.arrow[1]);
      await page.waitForTimeout(500);

      await chooseTool(page, "n");
      await pick(text.numberBackground, color("blue"));
      for (const at of plan.numbers) {
        await click(page, box, at);
        await page.waitForTimeout(350);
      }

      await chooseTool(page, "h");
      await drag(page, box, plan.highlight[0], plan.highlight[1]);
      await page.waitForTimeout(400);

      await chooseTool(page, "m");
      await drag(page, box, plan.mosaic[0], plan.mosaic[1]);
      await page.waitForTimeout(900);

      await chooseTool(page, "v");
      await page.waitForTimeout(600);
      await leave(page);
      await page.waitForTimeout(1200);
    },
  };
}
