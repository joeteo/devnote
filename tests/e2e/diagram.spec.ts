import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test, expect, editorBody, exportFolder, noteFile, openNote, readText, seed, statusBar, treeRow } from "./app.js";

const STATE_NOTE = [
  "stateDiagram-v2",
  "  state \\\"대기\\\" as IDLE",
  "  state \\\"측정\\\" as MEASURE",
  "  [*] --> IDLE",
  "  IDLE --> MEASURE: 타이머 인터럽트",
  "  MEASURE --> IDLE: 측정 완료",
].join("\\n");

/** 그린 크기(1026px)가 본문보다 넓다 */
const PACKET_NOTE = ["packet-beta", "  0-15: \\\"소스 포트\\\"", "  16-31: \\\"목적지 포트\\\""].join("\\n");

/** 다이어그램 하나가 든 노트를 만든다 */
async function seedDiagramNote(page: Page, title: string, source = STATE_NOTE): Promise<void> {
  await seed(
    page,
    `const r = await v.createNote('', '${title}'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id="' + n.id + '"><h1>${title}</h1><p>상태머신</p><figure data-diagram="mermaid"><pre><code data-lang="mermaid">${source.replace(/-->/g, "--&gt;")}</code></pre><figcaption>측정 상태</figcaption></figure></article>');`,
  );
}

/** 넣기 목록에 없는 종류(상태·블록)는 노트에 코드를 넣어 두고 더블클릭으로 연다 */
const STATE_SAMPLE = ["stateDiagram-v2", "  state \\\"상태 A\\\" as A", "  state \\\"상태 B\\\" as B", "  [*] --> A", "  A --> B: 이벤트", "  B --> A: 이벤트", "  B --> B: 타임아웃"].join("\\n");
const BLOCK_SAMPLE = ["block-beta", "  columns 1", "  B0[\\\"블록 1\\\"]", "  B1[\\\"블록 2\\\"]"].join("\\n");

async function openSeededDiagram(page: Page, title: string, source: string): Promise<void> {
  await seedDiagramNote(page, title, source);
  await openNote(page, title);
  await editorBody(page).locator("figure[data-diagram] .diagram-frame").dblclick();
}

async function exportAs(page: Page, title: string, format: RegExp): Promise<void> {
  await treeRow(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "내보내기…" }).click();
  const dialog = page.getByRole("dialog", { name: "내보내기" });
  await dialog.getByRole("radio", { name: format }).check();
  await dialog.getByRole("button", { name: "내보내기…" }).click();
  await expect(dialog).toHaveCount(0);
}

/** 한글을 입력기로 치듯 한 글자씩 조합해 넣는다 */
async function composeKorean(page: Page, text: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  for (const ch of text) {
    if (ch === " ") {
      await cdp.send("Input.insertText", { text: " " });
      continue;
    }
    await cdp.send("Input.imeSetComposition", { text: ch, selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.insertText", { text: ch });
  }
}

async function insertFlowchart(page: Page): Promise<void> {
  await editorBody(page).click();
  await page.keyboard.type("/다이어그램");
  await page.keyboard.press("Enter");
  const picker = page.getByRole("dialog", { name: "다이어그램 종류" });
  await picker.getByRole("button", { name: /흐름도/ }).click();
}

test.describe("다이어그램", () => {
  test("/ 메뉴로 흐름도를 넣고 그림 위에서 한글로 고치고, 잇고, 강조를 칠하면 Mermaid 코드로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '흐름');");
    await openNote(page, "흐름");
    await insertFlowchart(page);

    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("처리", { exact: true }).first()).toBeVisible();
    await dialog.getByText("처리", { exact: true }).first().dblclick();
    await page.keyboard.press("Control+A");
    await composeKorean(page, "클럭 초기화");
    await page.keyboard.press("Enter");
    await expect(dialog.getByText("클럭 초기화", { exact: true }).first()).toBeVisible();

    await dialog.getByText("처리 B", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "색", exact: true }).click();
    await dialog.getByRole("button", { name: "강조 빨강" }).click();

    const from = await dialog.getByText("처리 A", { exact: true }).first().boundingBox();
    const to = await dialog.getByText("시작", { exact: true }).first().boundingBox();
    if (from === null || to === null) throw new Error("도형이 보이지 않습니다");
    await page.keyboard.down("Alt");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up("Alt");
    await expect(dialog.getByRole("button", { name: "되돌리기" })).toBeEnabled();

    await page.keyboard.press("Control+Enter");
    await expect(dialog).toHaveCount(0);
    await expect(editorBody(page).locator("figure[data-diagram] .diagram-frame svg")).toBeVisible();
    await expect.poll(() => readText(noteFile(vault, "흐름.html")), { timeout: 6000 }).toMatch(/B\[클럭 초기화\][\s\S]*D --&gt; A[\s\S]*style E fill:#FEE2E2,stroke:#EF4444/);
  });

  test("새 다이어그램은 편집 화면을 닫을 때 노트에 들어가고, Ctrl+Z 한 번이면 빠진다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '넣기');");
    await openNote(page, "넣기");
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    const diagrams = editorBody(page).locator("figure[data-diagram]");

    await insertFlowchart(page);
    await expect(dialog.getByText("조건?", { exact: true }).first()).toBeVisible();
    await expect(diagrams).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "취소" })).toHaveCount(0);
    await dialog.getByRole("button", { name: /완료/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(diagrams).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "넣기.html")), { timeout: 6000 }).toContain('<figure data-diagram="mermaid">');

    await page.keyboard.press("Control+z");
    await expect(diagrams).toHaveCount(0);
  });

  test("선의 방향을 뒤집어도 그 선을 계속 고르고 있어 이어서 바꿀 수 있다. 보이지 않는 선·점 끝은 내놓지 않는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '뒤집기');");
    await openNote(page, "뒤집기");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("조건?", { exact: true }).first()).toBeVisible();
    const edge = dialog.locator(".edgePaths > path, path.flowchart-link").first();
    const box = await edge.boundingBox();
    if (box === null) throw new Error("선이 보이지 않는다");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const reverse = dialog.locator('.mw-popover [title="방향 뒤집기"]');
    await reverse.click();
    await expect(reverse).toBeVisible();

    await dialog.locator('.mw-popover [title="선 모양"]').click();
    await expect(dialog.locator('.mw-popover-panel [title="점선"]')).toBeVisible();
    await expect(dialog.locator('.mw-popover-panel [title="보이지 않는 선"]')).toBeHidden();
    await dialog.locator('.mw-popover [title="선 모양"]').click();
    await dialog.locator('.mw-popover [title="화살표"]').click();
    await expect(dialog.locator('.mw-popover-panel [title="양쪽 화살표"]')).toBeVisible();
    await expect(dialog.locator('.mw-popover-panel [title="점 끝"]')).toBeHidden();
    await expect(dialog.locator('.mw-popover-panel [title="양쪽 점 끝"]')).toBeHidden();

    await reverse.click();
    await page.keyboard.press("Control+Enter");
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "뒤집기.html")), { timeout: 6000 }).toContain("A([시작]) --&gt; B[처리]");
  });

  test("글자를 고치다 Esc 를 누르면 친 글자를 남기고 마친다. 그대로 닫아도 노트에 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '글자');");
    await openNote(page, "글자");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByText("처리 A", { exact: true }).first().dblclick();
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText("새 이름");
    await page.keyboard.press("Escape");
    await expect(dialog.getByText("새 이름", { exact: true }).first()).toBeVisible();
    for (let press = 0; press < 3 && (await dialog.count()) > 0; press += 1) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
    }
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "글자.html")), { timeout: 6000 }).toContain("D[새 이름]");
  });

  test("편집 화면이 열린 채 창을 닫아도 고친 것을 노트에 넣고 저장한다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '창닫기');");
    await openNote(page, "창닫기");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByRole("button", { name: "코드" }).click();
    await dialog.getByRole("textbox", { name: "Mermaid 코드" }).fill("flowchart TD\n  A[고친 처리] --> B[끝]");
    await expect(dialog.getByText("고친 처리", { exact: true }).first()).toBeVisible();
    const closed = app.waitForEvent("close");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await closed;
    expect(await readText(noteFile(vault, "창닫기.html"))).toContain("A[고친 처리]");
  });

  test("다이어그램 종류 고르기에는 흐름도·시퀀스만 있다", async ({ page }) => {
    await seed(page, "await v.createNote('', '종류');");
    await openNote(page, "종류");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "다이어그램 종류" });
    await expect(picker.getByRole("button")).toHaveCount(2);
    await expect(picker.getByRole("button", { name: /흐름도/ })).toBeVisible();
    await expect(picker.getByRole("button", { name: /시퀀스/ })).toBeVisible();
  });

  test("시퀀스 메시지에 번호를 붙였다 뗀다(autonumber)", async ({ page }) => {
    await seed(page, "await v.createNote('', '번호');");
    await openNote(page, "번호");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: /시퀀스/ }).click();
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("요청", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });
    const numbering = dialog.getByRole("button", { name: "번호 붙이기" });
    await expect(numbering).toHaveAttribute("aria-pressed", "false");
    await numbering.click();
    await expect(code).toHaveValue(/^\s*autonumber$/m);
    await expect(numbering).toHaveAttribute("aria-pressed", "true");
    await numbering.click();
    await expect(code).not.toHaveValue(/autonumber/);
  });

  test("시퀀스 메시지를 반복 조각으로 한 번만 감싸고, 조각 안 메시지에서는 풀기만 된다", async ({ page }) => {
    await seed(page, "await v.createNote('', '조각');");
    await openNote(page, "조각");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: /시퀀스/ }).click();
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("요청", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });

    await dialog.getByText("요청", { exact: true }).first().click();
    await expect(dialog.getByRole("button", { name: "조각으로 감싸기" })).toBeHidden();
    await dialog.getByRole("button", { name: "조각", exact: true }).click();
    await dialog.getByRole("button", { name: /반복/ }).click();
    await expect(code).toHaveValue(/  loop 반복\n    A->>B: 요청\n  end/);

    // 다시 그려 조각 안 메시지에 이름표가 붙은 뒤 누른다
    await expect(dialog.locator('text.messageText[data-mw-entity="event:4"]', { hasText: "요청" })).toHaveCount(1);
    await dialog.getByText("요청", { exact: true }).first().click();
    await expect(dialog.getByRole("button", { name: "조각", exact: true })).toHaveCount(0);
    await dialog.getByRole("button", { name: "조각 풀기" }).click();
    await expect(code).not.toHaveValue(/loop/);
    await expect(code).toHaveValue(/  A->>B: 요청/);
  });

  test("상태도의 방향을 왼쪽→오른쪽으로 바꿨다 다시 위→아래로 하면 direction TB 가 된다", async ({ page, vault }) => {
    await openSeededDiagram(page, "방향", STATE_SAMPLE);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("상태 A", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "왼쪽에서 오른쪽으로" }).click();
    await dialog.getByRole("button", { name: "위에서 아래로" }).click();
    await expect(dialog.getByText("TD", { exact: true })).toHaveCount(0);
    await page.keyboard.press("Control+Enter");
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "방향.html")), { timeout: 6000 }).toContain("direction TB");
  });

  test("시퀀스 참여자 이름을 바꾼 뒤에도 Esc 로 편집 화면을 닫는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '참여자');");
    await openNote(page, "참여자");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: /시퀀스/ }).click();
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("요청", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "참여자 넣기" }).click();
    await dialog.getByText("새 참여자", { exact: true }).first().dblclick();
    await page.keyboard.press("Control+A");
    await composeKorean(page, "센서");
    for (let press = 0; press < 4 && (await dialog.count()) > 0; press += 1) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
    }
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "참여자.html")), { timeout: 6000 }).toContain("센서");
  });

  test("시퀀스 생명선의 + 메뉴는 한국어로 뜨고 빈 곳을 누르면 닫힌다. 편집 화면의 생명선은 아래 참여자 상자에서 끝난다", async ({ page }) => {
    await seed(page, "await v.createNote('', '생명선');");
    await openNote(page, "생명선");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: /시퀀스/ }).click();
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("요청", { exact: true }).first()).toBeVisible();
    // 메시지는 생명선 + 로 넣는다. 연결 도구는 시퀀스에서 쓰이지 않아 두지 않는다
    await expect(dialog.getByRole("button", { name: "연결" })).toHaveCount(0);
    // 아래 참여자 상자까지 그려 생명선이 끝난다
    await expect(dialog.getByText("B", { exact: true })).toHaveCount(2);
    const lifeline = await dialog.locator("line.actor-line").first().boundingBox();
    const answer = await dialog.getByText("응답", { exact: true }).first().boundingBox();
    if (lifeline === null || answer === null) throw new Error("생명선이 보이지 않는다");
    // 마지막 메시지 아래 생명선 위에 마우스를 올리면 + 가 나온다
    await page.mouse.move(lifeline.x + lifeline.width / 2, answer.y + answer.height + 40);
    const plus = dialog.locator(".mw-lifeline-plus").last();
    await expect(plus).toBeVisible();
    await expect(plus).toHaveAttribute("title", /끌어서 다른 참여자로 메시지/);
    await page.mouse.move(10, 10);
    // 참여자 종류는 상자·사람만
    await dialog.getByText("A", { exact: true }).first().click();
    await dialog.locator('.mw-popover [title="참여자 종류"]').click();
    await expect(dialog.locator('.mw-popover-panel [title="상자"] svg')).toBeVisible();
    await expect(dialog.locator('.mw-popover-panel [title="사람"] svg')).toBeVisible();
    await expect(dialog.locator('.mw-popover-panel [title="queue"]')).toBeHidden();
    await dialog.locator('.mw-popover [title="참여자 종류"]').click();
    await page.keyboard.press("Escape");
    await page.mouse.move(lifeline.x + lifeline.width / 2, answer.y + answer.height + 40);
    await plus.click();
    const menu = dialog.locator(".mw-plus-menu");
    await expect(menu.getByRole("button", { name: /자기 메시지/ })).toBeVisible();
    const canvas = await dialog.locator(".diagram-canvas").boundingBox();
    await page.mouse.click((canvas?.x ?? 0) + 40, (canvas?.y ?? 0) + 40);
    await expect(menu).toHaveCount(0);
  });

  test("상태도: 상태를 시작·끝으로 지정하고 자기 전이를 달고, 분기를 넣는다. 상태 종류·메모·묶기 메뉴는 없다", async ({ page }) => {
    await openSeededDiagram(page, "상태머신", STATE_SAMPLE);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("상태 B", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });

    await dialog.getByText("상태 B", { exact: true }).first().click();
    await expect(dialog.getByRole("button", { name: "상태 종류" })).toBeHidden();
    await expect(dialog.getByRole("button", { name: "메모 달기" })).toBeHidden();
    await expect(dialog.getByRole("button", { name: "복합 상태로 묶기" })).toBeHidden();
    await dialog.getByRole("button", { name: "시작 상태" }).click();
    await expect(code).toHaveValue(/\[\*\] --> B/);
    await expect(code).not.toHaveValue(/\[\*\] --> A/);

    await dialog.getByText("상태 B", { exact: true }).first().click();
    await expect(dialog.getByRole("button", { name: "시작 상태" })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: "끝 상태" }).click();
    await expect(code).toHaveValue(/B --> \[\*\]/);
    await dialog.getByText("상태 B", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "끝 상태" }).click();
    await expect(code).not.toHaveValue(/B --> \[\*\]/);

    await dialog.getByText("상태 A", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "자기 전이" }).click();
    await expect(code).toHaveValue(/A --> A: 이벤트/);

    await dialog.getByRole("button", { name: "분기 넣기" }).click();
    await expect(code).toHaveValue(/state C1 <<choice>>/);
  });

  test("편집 화면의 Esc 는 고른 것을 풀고, 물러날 것이 없으면 [완료]처럼 닫는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '물러나기');");
    await openNote(page, "물러나기");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByText("처리 B", { exact: true }).first().click();
    await expect(dialog.getByRole("button", { name: "색", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "복제" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(editorBody(page).locator("figure[data-diagram]")).toHaveCount(1);
  });

  test("코드 칸에서 고치면 그림이 따라오고, 노트 그림에서 더블클릭하면 다시 연다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '코드');");
    await openNote(page, "코드");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });
    await code.fill("sequenceDiagram\n  participant M as MCU\n  participant S as 센서\n  M->>S: 측정 요청");
    await expect(dialog.getByText("측정 요청", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: /완료/ }).click();
    await expect.poll(() => readText(noteFile(vault, "코드.html")), { timeout: 6000 }).toContain("M-&gt;&gt;S: 측정 요청");

    await editorBody(page).locator("figure[data-diagram] .diagram-frame").dblclick();
    await expect(page.getByRole("dialog", { name: "다이어그램 편집" }).getByText("시퀀스")).toBeVisible();
  });

  test("그림을 한 번 누르면 다이어그램을 고르고, 캡션을 누르면 글 커서가 든다", async ({ page }) => {
    await seedDiagramNote(page, "고르기");
    await openNote(page, "고르기");
    const figure = editorBody(page).locator("figure[data-diagram]");
    await expect(figure.locator(".diagram-frame svg")).toBeVisible();
    await figure.locator(".diagram-frame").click();
    await expect(figure).toHaveClass(/ProseMirror-selectednode/);
    await figure.locator("figcaption").click();
    await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
  });

  test("고른 다이어그램의 모서리를 끌면 크기가 바뀌어 저장되고, 손잡이를 더블클릭하면 원래 크기로 돌아간다", async ({ page, vault }) => {
    await seedDiagramNote(page, "크기");
    await openNote(page, "크기");
    const figure = editorBody(page).locator("figure[data-diagram]");
    const card = figure.locator(".diagram-frame");
    await expect(card.locator("svg")).toBeVisible();
    await card.click();
    const handle = figure.locator(".figure-resize-handle.bottom-right");
    await expect(handle).toBeVisible();

    const area = await figure.boundingBox();
    const grip = await handle.boundingBox();
    if (area === null || grip === null) throw new Error("다이어그램 위치를 읽지 못했다");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    // 그린 크기보다 크게도 본문 폭까지 키울 수 있다
    await page.mouse.move(area.x + area.width + 200, grip.y, { steps: 8 });
    await expect(figure.locator(".figure-size-badge")).toHaveText("100%");
    await expect(figure.locator(".figure-size-badge")).toBeVisible();
    await page.mouse.up();

    await expect(figure).toHaveAttribute("data-width", "100");
    const after = await card.boundingBox();
    expect(Math.abs((after?.width ?? 0) - area.width)).toBeLessThan(2);
    const drawn = await card.locator("svg").boundingBox();
    expect(drawn?.width ?? 0).toBeGreaterThan(area.width - 60);
    await expect.poll(() => readText(noteFile(vault, "크기.html")), { timeout: 6000 }).toContain('<figure data-diagram="mermaid" data-width="100">');

    await card.click();
    await handle.dblclick();
    await expect(figure).not.toHaveAttribute("data-width", /.*/);
    await expect.poll(() => readText(noteFile(vault, "크기.html")), { timeout: 6000 }).not.toContain("data-width");
  });

  test("본문보다 넓게 그려지는 다이어그램은 본문 폭으로 보이고, 줄였다가 끝까지 끌면 다시 본문 폭이 된다", async ({ page, vault }) => {
    await seedDiagramNote(page, "패킷", PACKET_NOTE);
    await openNote(page, "패킷");
    const figure = editorBody(page).locator("figure[data-diagram]");
    const card = figure.locator(".diagram-frame");
    await expect(card.locator("svg")).toBeVisible();
    const area = await figure.boundingBox();
    if (area === null) throw new Error("다이어그램 위치를 읽지 못했다");
    expect(Math.abs(((await card.boundingBox())?.width ?? 0) - area.width)).toBeLessThan(2);
    const drawn = await card.locator("svg").boundingBox();
    const ratio = await card.locator("svg").evaluate((svg: SVGSVGElement) => svg.viewBox.baseVal.height / svg.viewBox.baseVal.width);
    // 줄여도 비율을 지킨다
    expect(Math.abs((drawn?.height ?? 0) - (drawn?.width ?? 0) * ratio)).toBeLessThan(2);

    await card.click();
    const handle = figure.locator(".figure-resize-handle.bottom-right");
    const drag = async (toX: number): Promise<void> => {
      const grip = await handle.boundingBox();
      if (grip === null) throw new Error("손잡이가 보이지 않는다");
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(toX, grip.y, { steps: 8 });
      await page.mouse.up();
    };
    await drag(area.x + area.width * 0.75);
    await expect(figure).toHaveAttribute("data-width", /^(4[89]|5[0-2])$/);
    await card.click();
    await drag(area.x + area.width + 200);
    await expect(figure).not.toHaveAttribute("data-width", /.*/);
    expect(Math.abs(((await card.boundingBox())?.width ?? 0) - area.width)).toBeLessThan(2);
    await expect.poll(() => readText(noteFile(vault, "패킷.html")), { timeout: 6000 }).not.toContain("data-width");
  });

  test("다이어그램에 마우스를 올려 크게 보기를 누르면 창에 맞춰 크게 보이고, Esc 로 닫히고, [편집]으로 편집 화면이 열린다", async ({ page }) => {
    await seedDiagramNote(page, "크게");
    await openNote(page, "크게");
    const card = editorBody(page).locator("figure[data-diagram] .diagram-frame");
    await expect(card.locator("svg")).toBeVisible();
    const inNote = await card.locator("svg").boundingBox();

    await card.hover();
    await page.getByRole("button", { name: "크게 보기" }).click();
    const viewer = page.getByRole("dialog", { name: "크게 보기" });
    await expect(viewer.locator(".viewer-diagram svg")).toBeVisible();
    await expect(viewer.getByText("측정 상태")).toBeVisible();
    const large = await viewer.locator(".viewer-diagram svg").boundingBox();
    expect(large?.width ?? 0).toBeGreaterThan((inNote?.width ?? 0) * 1.5);
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);

    await card.hover();
    await page.getByRole("button", { name: "크게 보기" }).click();
    await viewer.getByRole("button", { name: "편집" }).click();
    await expect(viewer).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "다이어그램 편집" })).toBeVisible();
  });

  test("그리지 못하는 코드는 그 자리에 알린다", async ({ page }) => {
    await seed(
      page,
      "const r = await v.createNote('', '오류'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id=\"' + n.id + '\"><h1>오류</h1><figure data-diagram=\"mermaid\"><pre><code data-lang=\"mermaid\">flowchart TD\\n  A[[[ --></code></pre></figure></article>');",
    );
    await openNote(page, "오류");
    await expect(editorBody(page).locator("figure[data-diagram] .diagram-frame.has-error")).toContainText("다이어그램을 그리지 못했습니다");
  });

  test("HTML·PDF 에는 그린 그림으로, 마크다운에는 ```mermaid 로 나가고, 다이어그램 글자로 노트를 찾는다", async ({ page, vault }) => {
    await seedDiagramNote(page, "상태");
    await openNote(page, "상태");
    await expect(editorBody(page).locator("figure[data-diagram] .diagram-frame svg")).toBeVisible();

    await exportAs(page, "상태", /HTML/);
    await expect(statusBar(page)).toContainText("상태.html 파일로 내보냈습니다.", { timeout: 20000 });
    const html = await readFile(join(exportFolder(vault), "상태.html"), "utf8");
    expect(html).toMatch(/<figure data-diagram="mermaid" class="has-caption"><div class="diagram-frame"><svg/);
    expect(html).toContain("타이머 인터럽트");
    expect(html).toContain("<figcaption>측정 상태</figcaption>");

    await exportAs(page, "상태", /PDF/);
    await expect(statusBar(page)).toContainText("상태.pdf 파일로 내보냈습니다.", { timeout: 30000 });

    await exportAs(page, "상태", /마크다운/);
    await expect(statusBar(page)).toContainText("상태.md 파일로 내보냈습니다.", { timeout: 20000 });
    const markdown = await readFile(join(exportFolder(vault), "상태.md"), "utf8");
    expect(markdown).toContain("```mermaid\nstateDiagram-v2\n");
    expect(markdown).toContain("IDLE --> MEASURE: 타이머 인터럽트");

    await page.keyboard.press("Control+Shift+F");
    await page.keyboard.type("타이머 인터럽트");
    await expect(page.locator(".search-panel")).toContainText("상태", { timeout: 6000 });
  });

  test("블록 칸을 누르고 강조를 칠하면 그 칸의 style 줄만 생긴다", async ({ page, vault }) => {
    await openSeededDiagram(page, "블록", BLOCK_SAMPLE);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByText("블록 1", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "색", exact: true }).click();
    await dialog.getByRole("button", { name: "강조 초록" }).click();
    await page.keyboard.press("Control+Enter");
    await expect.poll(() => readText(noteFile(vault, "블록.html")), { timeout: 6000 }).toContain("style B0 fill:#DCFCE7,stroke:#22C55E");
    expect(await readText(noteFile(vault, "블록.html"))).not.toContain("style B1");
  });
});
