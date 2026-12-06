import { join } from "node:path";
import type { Page } from "@playwright/test";
import { layoutOf } from "../../src/main/vault/layout.js";
import { createVersionStore, type VersionAuthor } from "../../src/main/vault/versions.js";
import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, treeRow } from "../../tests/e2e/app.js";
import { chooseTool, click, drag, imageBox, leave, openImageEditor } from "../../tests/e2e/image-editor-kit.js";
import { LINKED_TITLE, MAIN_TITLE, SAMPLE_FOLDER } from "../sample-vault/content.js";
import type { Session } from "./recorder.js";

/** 녹화할 장면. 샘플 노트가 열린 앱에서 시작한다. 새 노트가 필요한 장면은 prepare 로 녹화 전에 연다 */

const TYPE_DELAY = 70;

/** 샘플 폴더에 빈 노트를 만들어 연다 */
export function blankNote(title: string): (session: Session) => Promise<void> {
  return async ({ page }) => {
    await seed(page, `await v.createNote(${JSON.stringify(SAMPLE_FOLDER)}, ${JSON.stringify(title)});`);
    // 새로 고친 뒤 트리가 다 그려지면 폴더가 펼쳐져 있는지 본다
    await treeRow(page, SAMPLE_FOLDER).waitFor();
    await page.waitForTimeout(500);
    if (!(await treeRow(page, title).isVisible())) await treeRow(page, SAMPLE_FOLDER).click();
    await openNote(page, title);
    await editorBody(page).click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(600);
  };
}

async function typeSlowly(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text, { delay: TYPE_DELAY });
}

/** 글자 수만큼 커서 왼쪽을 고른다 */
async function selectBack(page: Page, count: number): Promise<void> {
  for (let step = 0; step < count; step += 1) await page.keyboard.press("Shift+ArrowLeft");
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

export async function diagramScene({ page }: Session): Promise<void> {
    const diagram = editorBody(page).locator("figure[data-diagram]").first();
    await diagram.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await diagram.locator("svg").dblclick();
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.waitFor();
    await page.waitForTimeout(900);
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });
    await code.click();
    await code.press("ControlOrMeta+End");
    await page.waitForTimeout(500);
    for (const part of ["\n  loop --> sleep", "[저전력 대기]", "\n  sleep --> ", "loop"]) {
      await code.pressSequentially(part, { delay: 70 });
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(900);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    if ((await dialog.count()) > 0) await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
  }

export async function searchScene({ page }: Session): Promise<void> {
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.waitForTimeout(500);
    for (const syllable of ["링", "크"]) {
      await page.keyboard.insertText(syllable);
      await page.waitForTimeout(350);
    }
    await page.waitForTimeout(900);
    await page.getByText("가리키는 노트를 지우면", { exact: false }).first().click();
    await page.waitForTimeout(1200);
    await page.getByText("[[ 를 치고 이름을 찾습니다", { exact: false }).first().click();
    await page.waitForTimeout(900);
  }

export async function slashMenuScene({ page }: Session): Promise<void> {
    const body = editorBody(page);
    await body.locator("h2").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    for (const key of "/표") {
      await page.keyboard.type(key, { delay: 120 });
    }
    await expect(page.getByRole("listbox").first()).toBeVisible();
    await page.waitForTimeout(700);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    for (const [index, cell] of ["포트", "속도", "용도", "COM3", "115200", "디버그 콘솔"].entries()) {
      if (index > 0) await page.keyboard.press("Tab");
      await page.keyboard.type(cell, { delay: 110 });
    }
  }

export async function imageEditorScene({ page }: Session): Promise<void> {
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
    await page.keyboard.type("여기를 고친다", { delay: 120 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    await leave(page);
  }

// 사이트 기능 페이지 장면

export const markdownInputPrepare = blankNote("UART 설정");
export async function markdownInputScene({ page }: Session): Promise<void> {
  await typeSlowly(page, "## 연결 설정");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "- 보드레이트 **115200**");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "8N1, 흐름 제어 없음");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "- [ ] 케이블 확인");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "로그는 ==COM3== 으로 나오고, 한 비트는 $T = 1/f$ 다");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "```c ");
  await typeSlowly(page, "uart_init(115200);");
  await page.waitForTimeout(800);
}

export const markdownPastePrepare = blankNote("WSL 설치");
const PASTED_MARKDOWN = [
  "## WSL 설치",
  "",
  "1. PowerShell 을 **관리자 권한**으로 엽니다",
  "2. 아래 명령을 실행합니다",
  "",
  "```powershell",
  "wsl --install -d Ubuntu",
  "```",
  "",
  "| 배포판 | 실행 |",
  "|---|---|",
  "| Ubuntu | `wsl -d Ubuntu` |",
  "| Debian | `wsl -d Debian` |",
  "",
  "> [!TIP]",
  "> 설치가 끝나면 재부팅합니다",
].join("\n");
export async function markdownPasteScene({ app, page }: Session): Promise<void> {
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), PASTED_MARKDOWN);
  await page.waitForTimeout(600);
  await page.keyboard.press("ControlOrMeta+v");
  await page.waitForTimeout(1500);
}

export const tablePrepare = blankNote("핀 배치");
export async function tableScene({ page }: Session): Promise<void> {
  await typeSlowly(page, "/표");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  for (const [index, cell] of ["핀", "기능", "비고", "PA9", "USART1 TX", "", "PA10", "USART1 RX"].entries()) {
    if (index > 0) await page.keyboard.press("Tab");
    if (cell !== "") await typeSlowly(page, cell);
  }
  const body = editorBody(page);
  const menu = page.getByRole("menu", { name: "표" });
  const cells = body.locator("td");
  await cells.nth(2).click();
  await page.keyboard.down("Shift");
  await cells.nth(5).click();
  await page.keyboard.up("Shift");
  await page.waitForTimeout(400);
  await cells.nth(2).click({ button: "right" });
  await page.waitForTimeout(500);
  await menu.getByRole("menuitem", { name: "셀 합치기" }).click();
  const merged = body.locator("td[rowspan='2']");
  await merged.click();
  await typeSlowly(page, "디버그 콘솔");
  for (const item of ["가운데 정렬", "가운데 맞춤", "배경 노랑"]) {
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
}

export const codeBlockPrepare = blankNote("링 버퍼");
export async function codeBlockScene({ page }: Session): Promise<void> {
  await typeSlowly(page, "/코드");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  for (const [index, line] of ["uint16_t next = (head + 1) % SIZE;", "if (next != tail) buf[head] = byte;", "head = next;"].entries()) {
    if (index > 0) await page.keyboard.press("Enter");
    await page.keyboard.type(line, { delay: 35 });
  }
  const block = editorBody(page).locator(".code-block");
  await page.waitForTimeout(500);
  await block.getByRole("button", { name: "코드 언어" }).click();
  await page.waitForTimeout(500);
  await page.keyboard.type("c", { delay: 150 });
  await page.waitForTimeout(400);
  await page.getByRole("option", { name: "C", exact: true }).click();
  await page.waitForTimeout(800);
  await block.hover();
  await page.waitForTimeout(400);
  await block.getByRole("button", { name: "코드 복사" }).click();
  await page.waitForTimeout(1000);
}

export const mathPrepare = blankNote("보드레이트");
export async function mathScene({ page }: Session): Promise<void> {
  await typeSlowly(page, "전류는 ");
  await typeSlowly(page, "$I = V/R$");
  await typeSlowly(page, " 로 구합니다");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "$$\\text{baud} = \\frac{f_{PCLK}}{16 \\times \\text{DIV}}$$");
  await page.waitForTimeout(900);
  await editorBody(page).locator(".math-block").click();
  const input = page.getByRole("textbox", { name: "LaTeX" });
  await input.press("End");
  await page.waitForTimeout(300);
  await input.pressSequentially(" \\approx 115200", { delay: TYPE_DELAY });
  await page.waitForTimeout(500);
  await input.press("Enter");
  await page.waitForTimeout(600);
}

export const calloutPrepare = blankNote("펌웨어 올리기");
export async function calloutScene({ page }: Session): Promise<void> {
  await typeSlowly(page, "/콜아웃");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await typeSlowly(page, "올리기 전에 보드 전원을 확인합니다");
  const first = editorBody(page).locator(".callout").first();
  await first.getByRole("button", { name: "콜아웃 종류" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("option", { name: "팁" }).click();
  await page.waitForTimeout(400);
  await first.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await typeSlowly(page, "/콜아웃");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await typeSlowly(page, "부트로더 영역은 지우지 않습니다");
  await page.keyboard.press("ControlOrMeta+Alt+l");
  await page.waitForTimeout(500);
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(180);
  }
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
}

export const textFormatPrepare = blankNote("클럭 계산");
/** 글을 다 쓴 뒤 앞에서부터 글자 수로 골라 색을 입힌다. 색을 입힌 바로 뒤에 이어 치면 그 색이 따라온다 */
export async function textFormatScene({ page }: Session): Promise<void> {
  const body = editorBody(page);
  const select = async (from: number, length: number) => {
    await body.focus();
    await page.keyboard.press("Home");
    for (let step = 0; step < from; step += 1) await page.keyboard.press("ArrowRight");
    for (let step = 0; step < length; step += 1) await page.keyboard.press("Shift+ArrowRight");
    await page.waitForTimeout(300);
  };
  await typeSlowly(page, "주의 APB2 클럭 f");
  await page.getByRole("button", { name: "아래첨자" }).click();
  await typeSlowly(page, "PCLK2");
  await page.getByRole("button", { name: "아래첨자" }).click();
  await typeSlowly(page, " 는 84 MHz, 분주비는 2");
  await page.keyboard.press("ControlOrMeta+Shift+Equal");
  await typeSlowly(page, "4");
  await page.keyboard.press("ControlOrMeta+Shift+Equal");
  await typeSlowly(page, " 입니다");
  await select(0, 2);
  await page.getByRole("button", { name: "글자색" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "빨강", exact: true }).click();
  await select(20, 6);
  await page.getByRole("button", { name: "형광" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "형광 노랑" }).click();
  await body.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(300);
  await page.keyboard.press("ControlOrMeta+Alt+f");
  const footnote = page.getByRole("textbox", { name: "각주 내용" });
  await footnote.pressSequentially("RM0090 6.3절", { delay: TYPE_DELAY });
  await page.waitForTimeout(300);
  await footnote.press("Enter");
  await page.keyboard.type(".");
  await page.waitForTimeout(800);
}

/** 빠른 열기로 찾을 노트. 폴더마다 몇 개씩 */
const QUICK_OPEN_NOTES: readonly { folder: string; title: string; body: string }[] = [
  { folder: "펌웨어", title: "I2C 버스 복구 루틴", body: "<p>SDA 가 LOW 로 묶이면 SCL 을 9번 토글해 슬레이브를 풀어 준다.</p>" },
  { folder: "펌웨어", title: "UART 설정", body: "<p>115200, 8N1, 흐름 제어 없음.</p>" },
  { folder: "펌웨어", title: "부트로더 업데이트", body: "<p>부트로더 영역은 지우지 않는다.</p>" },
  { folder: "개발환경", title: "WSL 설치", body: "<p><code>wsl --install -d Ubuntu</code></p>" },
  { folder: "개발환경", title: "Docker 설치", body: "<p>WSL 2 엔진을 켠다.</p>" },
];

/** 폴더 둘에 노트를 채우고 둘러보기 노트를 연다 */
export async function quickOpenPrepare({ page }: Session): Promise<void> {
  const folders = [...new Set(QUICK_OPEN_NOTES.map((note) => note.folder))];
  const createFolders = folders.map((folder) => `await v.createCategory('', ${JSON.stringify(folder)});`);
  const createNotes = QUICK_OPEN_NOTES.map(({ folder, title, body }) => {
    const [f, t, b] = [folder, title, body].map((value) => JSON.stringify(value));
    return `{ const n = (await v.createNote(${f}, ${t})).result.note; const h = await v.readNote(${f}, n.fileName); await v.saveNote(${f}, n.fileName, h.replace('</h1>', '</h1>' + ${b})); }`;
  });
  await seed(page, [...createFolders, ...createNotes].join(" "));
  await treeRow(page, SAMPLE_FOLDER).waitFor();
  await page.waitForTimeout(500);
  if (!(await treeRow(page, MAIN_TITLE).isVisible())) await treeRow(page, SAMPLE_FOLDER).click();
  await openNote(page, MAIN_TITLE);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(600);
}

/** Ctrl+P 로 노트를 찾아 열고, Ctrl+Shift+P 로 명령을 찾아 콜아웃을 넣는다 */
export async function quickOpenScene({ page }: Session): Promise<void> {
  await page.keyboard.press("ControlOrMeta+P");
  const quickOpen = page.getByRole("dialog", { name: "빠른 열기" });
  await quickOpen.waitFor();
  await page.waitForTimeout(900);
  await page.keyboard.type("I2C", { delay: 250 });
  await expect(quickOpen.getByRole("option").first()).toContainText("I2C 버스 복구 루틴");
  await page.waitForTimeout(900);
  await page.keyboard.press("Enter");
  await expect(page.locator(".note-title")).toHaveValue("I2C 버스 복구 루틴");
  await page.waitForTimeout(1000);

  await editorBody(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ControlOrMeta+Shift+P");
  const commands = page.getByRole("dialog", { name: "명령 팔레트" });
  await commands.waitFor();
  await page.waitForTimeout(900);
  for (const syllable of ["콜", "아", "웃"]) {
    await page.keyboard.insertText(syllable);
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(900);
  await page.keyboard.press("Enter");
  await expect(commands).toHaveCount(0);
  await typeSlowly(page, "전원을 다시 넣기 전에 먼저 시도한다");
  await page.waitForTimeout(800);
}

export const linksPrepare = blankNote("오늘 할 일");
/** [[ 로 링크를 걸고, 미리 보고, 따라가서 그 노트의 백링크에 방금 쓴 노트가 보이는 데까지 */
export async function linksScene({ page, vault }: Session): Promise<void> {
  await typeSlowly(page, "링크 거는 법은 ");
  await typeSlowly(page, "[[링크");
  await expect(page.getByRole("listbox", { name: "노트 링크" }).getByRole("option").first()).toContainText(LINKED_TITLE);
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await typeSlowly(page, " 에 정리했다");
  await expect.poll(() => readText(noteFile(vault, SAMPLE_FOLDER, "오늘-할-일.html")), { timeout: 6000 }).toContain("note://");
  const link = editorBody(page).locator("a[href^='note://']");
  await link.hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.waitForTimeout(1800);
  await link.click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".note-title")).toHaveValue(LINKED_TITLE);
  // 커서가 열린 노트의 링크 위에 남아 미리보기를 띄우지 않게 비킨다
  await page.mouse.move(700, 700, { steps: 8 });
  const backlinks = page.getByRole("region", { name: "이 노트를 참조하는 노트" });
  await expect(backlinks).toContainText("오늘 할 일");
  await page.waitForTimeout(1000);
  await backlinks.getByRole("button", { name: /오늘 할 일/ }).hover();
  await page.waitForTimeout(800);
  await backlinks.getByRole("button", { name: /오늘 할 일/ }).click();
  await page.waitForTimeout(1000);
}

const HISTORY_TITLE = "UART 로그 깨짐";
/** 쓴 판, AI 가 원인을 정리한 판, 그 정리를 지워 버린 지금 상태 */
const HISTORY_VERSIONS: readonly { body: string; author: VersionAuthor; hoursAgo: number }[] = [
  { body: "<h2>증상</h2><p>부팅 직후 로그가 깨진다.</p>", author: "user", hoursAgo: 26 },
  {
    body: "<h2>증상</h2><p>부팅 직후 로그가 깨진다.</p><h2>원인</h2><p>클럭을 설정하기 전에 UART 를 초기화해 보드레이트가 어긋났다.</p><h2>해결</h2><p><code>SystemClock_Config()</code> 뒤로 <code>MX_USART1_UART_Init()</code> 를 옮긴다.</p>",
    author: "ai",
    hoursAgo: 23,
  },
];
const HISTORY_CURRENT = "<h2>증상</h2><p>부팅 직후 로그가 깨진다.</p><p>케이블 바꿔 볼 것</p>";

/** 버전이 쌓인 노트를 만든다. 버전은 시간을 정해 남겨야 해서 앱의 버전 저장소에 직접 쓴다 */
export async function historyPrepare({ page, vault }: Session): Promise<void> {
  const note = await page.evaluate(async ([folder, title]) => {
    const { result } = await window.devnote.vault.createNote(folder, title);
    if (!result.ok) throw new Error("노트를 만들지 못했다");
    return result.note;
  }, [SAMPLE_FOLDER, HISTORY_TITLE] as const);
  const path = noteFile(vault, SAMPLE_FOLDER, note.fileName);
  const html = await readText(path);
  const withBody = (body: string) => html.replace("</h1>", `</h1>${body}`);
  const versions = createVersionStore(layoutOf(vault));
  for (const version of HISTORY_VERSIONS) {
    await versions.snapshot(note.id, withBody(version.body), version.author, new Date(Date.now() - version.hoursAgo * 3_600_000).toISOString());
  }
  await page.evaluate(
    async ([folder, fileName, next]) => window.devnote.vault.saveNote(folder, fileName, next),
    [SAMPLE_FOLDER, note.fileName, withBody(HISTORY_CURRENT)] as const,
  );
  await page.evaluate("location.reload()");
  await page.locator(".tree-panel").waitFor();
  await openNote(page, HISTORY_TITLE);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(600);
}

/** 지난 판을 미리 보고 AI 가 정리한 판으로 되돌린다 */
export async function historyScene({ page }: Session): Promise<void> {
  await treeRow(page, HISTORY_TITLE).click({ button: "right" });
  await page.waitForTimeout(500);
  await page.getByRole("menuitem", { name: "버전 기록" }).click();
  const dialog = page.getByRole("dialog", { name: "버전 기록" });
  await dialog.waitFor();
  await page.waitForTimeout(1200);
  for (const index of [2, 1]) {
    await dialog.locator(".history-version").nth(index).click();
    await page.waitForTimeout(1400);
  }
  await dialog.getByRole("button", { name: "이 버전으로 되돌리기" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editorBody(page)).toContainText("SystemClock_Config");
  await page.waitForTimeout(1500);
}

/** 노트를 지우고 알림에서 되돌린 뒤, 다시 지워 휴지통 창에서 살린다. 우클릭으로 지워 연 노트는 그대로 둔다 */
export async function trashScene({ page }: Session): Promise<void> {
  const moveToTrash = async () => {
    await treeRow(page, LINKED_TITLE).click({ button: "right" });
    await page.waitForTimeout(500);
    await page.getByRole("menuitem", { name: /휴지통/ }).click();
    await expect(treeRow(page, LINKED_TITLE)).toHaveCount(0);
    await page.waitForTimeout(1200);
  };
  await moveToTrash();
  await statusBar(page).getByRole("button", { name: "되돌리기" }).click();
  await expect(treeRow(page, LINKED_TITLE)).toBeVisible();
  await page.waitForTimeout(1200);
  await moveToTrash();
  await page.getByRole("button", { name: "휴지통" }).click();
  const trash = page.getByRole("dialog", { name: "휴지통" });
  await trash.waitFor();
  await page.waitForTimeout(1200);
  await trash.locator(".trash-entry", { hasText: LINKED_TITLE }).getByRole("button", { name: "복원" }).click();
  await expect(treeRow(page, LINKED_TITLE)).toBeVisible();
  await page.waitForTimeout(800);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
}

/** 폴더째 PDF 로. 저장 창 대신 DEVNOTE_EXPORT_DIR 에 쓴다 */
export async function exportScene({ page }: Session): Promise<void> {
  await treeRow(page, SAMPLE_FOLDER).click({ button: "right" });
  await page.waitForTimeout(500);
  await page.getByRole("menuitem", { name: "내보내기…" }).click();
  const dialog = page.getByRole("dialog", { name: "내보내기" });
  await dialog.waitFor();
  await page.waitForTimeout(900);
  await dialog.getByRole("button", { name: "포함된 노트 보기" }).click();
  await page.waitForTimeout(1200);
  await dialog.getByRole("radio", { name: /PDF/ }).check();
  await page.waitForTimeout(900);
  await dialog.getByLabel("첫 장에 목차 넣기(쪽 번호)").check();
  await page.waitForTimeout(900);
  await dialog.getByRole("button", { name: "내보내기…" }).click();
  await expect(statusBar(page)).toContainText("파일로 내보냈습니다", { timeout: 20000 });
  await page.waitForTimeout(1200);
}

/** 그림 장면. 붙여 넣을 캡처(PNG)를 받아 새 노트에서 시작한다 */
export function figuresPrepare(): (session: Session) => Promise<void> {
  return blankNote("전원 시퀀스 정리");
}
export function figuresScene(images: readonly Buffer[], captions: readonly string[]): (session: Session) => Promise<void> {
  return async ({ page }) => {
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
  };
}

/** 이미지 편집기의 도구를 두루 쓰는 장면. 붙여 넣은 그림 하나를 편집한다. 좌표는 그림 위의 비율이다 */
export interface AnnotationPlan {
  readonly size: readonly [number, number];
  /** 반투명 채움 사각형으로 둘러쌀 곳 */
  readonly box: readonly [[number, number], [number, number]];
  /** 글상자 자리와 글, 거기서 사각형으로 가는 화살표 */
  readonly note: { readonly at: [number, number]; readonly text: string; readonly arrow: readonly [[number, number], [number, number]] };
  /** 번호를 찍을 곳 */
  readonly numbers: readonly [number, number][];
  /** 형광펜으로 그을 곳 */
  readonly highlight: readonly [[number, number], [number, number]];
  /** 모자이크로 가릴 곳 */
  readonly mosaic: readonly [[number, number], [number, number]];
}

export function annotatePrepare(png: Buffer): (session: Session) => Promise<void> {
  return async (session) => {
    await blankNote("리셋 타이밍")(session);
    await pastePng(session.page, png);
    await expect(editorBody(session.page).locator("figure[data-img]")).toHaveCount(1);
    await session.page.mouse.move(0, 0);
    await session.page.waitForTimeout(600);
  };
}

export function annotateScene(plan: AnnotationPlan): (session: Session) => Promise<void> {
  return async ({ page }) => {
    await openImageEditor(page);
    const box = await imageBox(page, [plan.size[0], plan.size[1]]);
    const panel = page.locator(".image-tool-panel");
    const pick = async (group: string, name: string) => {
      await panel.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }).click();
      await page.waitForTimeout(250);
    };
    await page.waitForTimeout(500);

    await chooseTool(page, "r");
    await pick("선 색", "빨강");
    await pick("채우기", "반투명");
    await drag(page, box, plan.box[0], plan.box[1]);
    await page.waitForTimeout(500);

    await chooseTool(page, "t");
    await click(page, box, plan.note.at);
    await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.type(plan.note.text, { delay: 90 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await pick("배경", "연한노랑");
    await pick("테두리", "주황");

    await chooseTool(page, "a");
    await pick("선 색", "주황");
    await drag(page, box, plan.note.arrow[0], plan.note.arrow[1]);
    await page.waitForTimeout(500);

    await chooseTool(page, "n");
    await pick("번호 배경", "파랑");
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
  };
}
