import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect, clipboardImage, editorBody, exportFolder, noteFile, openNote, readText, seed, statusBar, treeRow } from "./app.js";

/** 여러 시험이 노트에 넣어 두는 시퀀스 */
const SEQUENCE_NOTE = ["sequenceDiagram", "  participant M as MCU", "  participant S as 센서", "  M->>S: 타이머 인터럽트", "  S-->>M: 측정 완료"].join("\\n");

/** 그린 크기가 본문보다 좁은 흐름도. 시험 창(1024px)의 본문에도 여유 있게 들어간다 */
const SMALL_NOTE = ["flowchart LR", "  A[시작] --> B[끝]"].join("\\n");

/** 그린 크기가 본문보다 넓은 흐름도 */
const WIDE_NOTE = ["flowchart LR", "  A[단계 1] --> B[단계 2] --> C[단계 3] --> D[단계 4] --> E[단계 5] --> F[단계 6] --> G[단계 7] --> H[단계 8]"].join("\\n");

/** 다이어그램 하나가 든 노트를 만든다 */
async function seedDiagramNote(page: Page, title: string, source = SEQUENCE_NOTE): Promise<void> {
  await seed(
    page,
    `const r = await v.createNote('', '${title}'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id="' + n.id + '"><h1>${title}</h1><p>통신 순서</p><figure data-diagram="mermaid"><pre><code data-lang="mermaid">${source.replace(/>/g, "&gt;")}</code></pre><figcaption>측정 순서</figcaption></figure></article>');`,
  );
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

/** 편집 화면을 [완료]로 닫는다. 열린 채 끝내면 앱 종료가 "종료할까요?" 에 막힌다 */
async function finishEditing(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
  await dialog.getByRole("button", { name: /완료/ }).click();
  await expect(dialog).toHaveCount(0);
}

/** 종류 고르기에서 그 종류를 넣고 편집 화면을 연다 */
async function insertKind(page: Page, kind: RegExp): Promise<void> {
  await editorBody(page).click();
  await page.keyboard.type("/다이어그램");
  await page.keyboard.press("Enter");
  await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: kind }).click();
}

/** 그림 요소의 가운데를 누른다. Visimer 그림은 겹친 요소가 많아 요소를 누르는 대신 그 자리를 누른다 */
async function clickCenter(page: Page, locator: Locator): Promise<void> {
  // 그림은 열린 뒤 그려진다. 그려질 때까지 기다린다
  await locator.waitFor();
  const box = await locator.boundingBox();
  if (box === null) throw new Error("not visible");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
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
    await page.keyboard.press("ControlOrMeta+A");
    await composeKorean(page, "클럭 초기화");
    await page.keyboard.press("Enter");
    await expect(dialog.getByText("클럭 초기화", { exact: true }).first()).toBeVisible();

    // 이름을 바꾸면 편집 화면이 그림을 다시 그린다. 다시 그리는 동안 고른 것과 메뉴가 사라질 수 있어, 다 그린 뒤의 도형을 다시 골라 칠한다
    await expect(async () => {
      await dialog.getByText("처리 B", { exact: true }).first().click({ timeout: 2000 });
      await dialog.getByRole("button", { name: "색", exact: true }).click({ timeout: 2000 });
      await dialog.getByRole("button", { name: "강조 빨강" }).click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });

    // 칠한 뒤에도 다시 그린다. 다 그려 자리가 멈춘 뒤에 잰다(그리는 중이면 도형이 잠깐 없다)
    const shapeBox = async (name: string) => dialog.getByText(name, { exact: true }).first().boundingBox({ timeout: 2000 });
    const settledBoxes = async () => {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const first = [await shapeBox("처리 A"), await shapeBox("시작")];
        await page.waitForTimeout(200);
        const again = [await shapeBox("처리 A"), await shapeBox("시작")];
        if (first[0] && first[1] && JSON.stringify(first) === JSON.stringify(again)) return { from: first[0], to: first[1] };
      }
      throw new Error("도형이 보이지 않습니다");
    };
    const { from, to } = await settledBoxes();
    await page.keyboard.down("Alt");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up("Alt");
    await expect(dialog.getByRole("button", { name: "되돌리기" })).toBeEnabled();

    await page.keyboard.press("ControlOrMeta+Enter");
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
    await expect.poll(() => readText(noteFile(vault, "넣기.html")), { timeout: 6000 }).toMatch(/<figure data-diagram="mermaid" data-id="dg_[0-9a-f]{12}">/);

    await page.keyboard.press("ControlOrMeta+z");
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
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "뒤집기.html")), { timeout: 6000 }).toContain("A([시작]) --&gt; B[처리]");
  });

  test("글자를 고치다 Esc 를 누르면 친 글자를 남기고 마친다. 그대로 닫아도 노트에 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '글자');");
    await openNote(page, "글자");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByText("처리 A", { exact: true }).first().dblclick();
    await page.keyboard.press("ControlOrMeta+A");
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

  test("편집 화면이 열린 채 창을 닫으면 종료할지 묻고, 취소하면 그대로, 종료하면 고친 것을 노트에 넣고 저장한다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '창닫기');");
    await openNote(page, "창닫기");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByRole("button", { name: "코드" }).click();
    await dialog.getByRole("textbox", { name: "Mermaid 코드" }).fill("flowchart TD\n  A[고친 처리] --> B[끝]");
    await expect(dialog.getByText("고친 처리", { exact: true }).first()).toBeVisible();
    const requestClose = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await requestClose();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toContainText("DevNote 를 종료할까요?");
    await expect(ask).toContainText("노트에 넣고 종료합니다");
    // Esc 는 묻는 창만 닫고 편집 화면은 그대로 둔다
    await page.keyboard.press("Escape");
    await expect(ask).toHaveCount(0);
    await expect(dialog).toBeVisible();
    expect(app.windows()).toHaveLength(1);

    const closed = app.waitForEvent("close");
    await requestClose();
    // 누르면 창이 닫히므로 누르기 뒤의 기다림이 없는 dispatchEvent 로 누른다
    await page.getByRole("alertdialog").getByRole("button", { name: "종료" }).dispatchEvent("click");
    await closed;
    expect(await readText(noteFile(vault, "창닫기.html"))).toContain("A[고친 처리]");
  });

  test("다이어그램 종류 고르기에는 그림에서 편집하는 흐름도·시퀀스·패킷과 코드로 쓰는 타이밍·레지스터가 있다", async ({ page }) => {
    await seed(page, "await v.createNote('', '종류');");
    await openNote(page, "종류");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    const picker = page.getByRole("dialog", { name: "다이어그램 종류" });
    const onPicture = picker.getByRole("region", { name: "그림에서 편집" });
    const asCode = picker.getByRole("region", { name: "코드로 쓰는 그림" });
    await expect(onPicture.getByRole("button")).toHaveCount(3);
    for (const name of [/흐름도/, /시퀀스/, /패킷/]) await expect(onPicture.getByRole("button", { name })).toBeVisible();
    await expect(asCode.getByRole("button")).toHaveCount(2);
    for (const name of [/타이밍/, /레지스터/]) await expect(asCode.getByRole("button", { name })).toBeVisible();
    // 예시 그림이 카드마다 그려진다
    await expect(picker.locator(".diagram-kind-preview svg")).toHaveCount(5);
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
    await finishEditing(page);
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
    await page.keyboard.press("ControlOrMeta+A");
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
    await finishEditing(page);
  });

  test("흐름도에서 도형 둘을 Ctrl+클릭으로 골라 지우면 되돌리기 한 번에 둘 다 돌아온다", async ({ page }) => {
    await seed(page, "await v.createNote('', '여럿');");
    await openNote(page, "여럿");
    await insertFlowchart(page);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await expect(dialog.getByText("처리 A", { exact: true }).first()).toBeVisible();
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });
    const before = await code.inputValue();
    await dialog.getByText("처리 A", { exact: true }).first().click();
    await dialog.getByText("처리 B", { exact: true }).first().click({ modifiers: ["ControlOrMeta"] });
    await page.keyboard.press("Delete");
    await expect(code).not.toHaveValue(/처리 A|처리 B/);
    await dialog.getByRole("button", { name: "되돌리기" }).click();
    await expect(code).toHaveValue(before);
    await finishEditing(page);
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
    await finishEditing(page);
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

  test("다이어그램 캡션 글자를 마우스로 끌면 다이어그램이 아니라 글자가 골라지고, 친 글자로 바뀐다", async ({ page, vault }) => {
    await seedDiagramNote(page, "캡션끌기");
    await openNote(page, "캡션끌기");
    const figure = editorBody(page).locator("figure[data-diagram]");
    await expect(figure.locator(".diagram-frame svg")).toBeVisible();

    // 캡션 글자 처음부터 끝까지 끈다(사람처럼 여러 걸음으로)
    const caption = figure.locator("figcaption");
    const box = await caption.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, right: rect.right, y: rect.top + rect.height / 2 };
    });
    await page.mouse.move(box.left + 1, box.y);
    await page.mouse.down();
    await page.mouse.move(box.right - 1, box.y, { steps: 12 });
    await page.mouse.up();
    await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("측정 순서");

    await page.keyboard.insertText("새 캡션");
    await expect(caption).toHaveText("새 캡션");
    await expect.poll(() => readText(noteFile(vault, "캡션끌기.html")), { timeout: 6000 }).toContain("<figcaption>새 캡션</figcaption>");
  });

  test("다이어그램 캡션 글 옆 빈 곳에서 끌어도 글자가 골라지고, 복사해 빈 줄에 붙이면 캡션 글만 들어간다", async ({ page }) => {
    await seedDiagramNote(page, "캡션복사");
    await openNote(page, "캡션복사");
    const figure = editorBody(page).locator("figure[data-diagram]");
    await expect(figure.locator(".diagram-frame svg")).toBeVisible();

    // 캡션 글 오른쪽 빈 곳(그림 폭 안)에서 글 처음까지 끈다
    const caption = figure.locator("figcaption");
    const area = await figure.boundingBox();
    const text = await caption.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, y: rect.top + rect.height / 2 };
    });
    if (area === null) throw new Error("다이어그램 위치를 읽지 못했다");
    await page.mouse.move(area.x + area.width - 10, text.y);
    await page.mouse.down();
    await page.mouse.move(text.left + 1, text.y, { steps: 12 });
    await page.mouse.up();
    await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("측정 순서");

    // 다이어그램 위 문단 앞에 빈 줄을 만들어 붙인다
    await page.keyboard.press("ControlOrMeta+c");
    await editorBody(page).locator("p", { hasText: "통신 순서" }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(editorBody(page).locator("p").first()).toHaveText("측정 순서");
    await expect(editorBody(page).locator("figure[data-diagram]")).toHaveCount(1);
  });

  test("다이어그램 캡션 끝에서 Enter 를 누르면 다이어그램 아래 새 문단으로 내려간다", async ({ page, vault }) => {
    await seedDiagramNote(page, "캡션엔터");
    await openNote(page, "캡션엔터");
    const figure = editorBody(page).locator("figure[data-diagram]");
    await expect(figure.locator(".diagram-frame svg")).toBeVisible();
    await figure.locator("figcaption").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("다이어그램 아래 문단");
    await expect(figure.locator("figcaption")).toHaveText("측정 순서");
    await expect.poll(() => readText(noteFile(vault, "캡션엔터.html")), { timeout: 6000 }).toMatch(
      /<figcaption>측정 순서<\/figcaption>\s*<\/figure>\s*<p>다이어그램 아래 문단<\/p>/,
    );
  });

  test("고른 다이어그램의 모서리를 끌면 크기가 바뀌어 저장되고, 손잡이를 더블클릭하면 원래 크기로 돌아간다", async ({ page, vault }) => {
    await seedDiagramNote(page, "크기", SMALL_NOTE);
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
    await expect.poll(() => readText(noteFile(vault, "크기.html")), { timeout: 6000 }).toMatch(/<figure data-diagram="mermaid" data-id="dg_[0-9a-f]{12}" data-width="100">/);

    await card.click();
    await handle.dblclick();
    await expect(figure).not.toHaveAttribute("data-width", /.*/);
    await expect.poll(() => readText(noteFile(vault, "크기.html")), { timeout: 6000 }).not.toContain("data-width");
  });

  test("본문보다 넓게 그려지는 다이어그램은 본문 폭으로 보이고, 줄였다가 끝까지 끌면 다시 본문 폭이 된다", async ({ page, vault }) => {
    await seedDiagramNote(page, "넓은그림", WIDE_NOTE);
    await openNote(page, "넓은그림");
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
      // 고른 뒤에야 손잡이가 보인다
      await expect(handle).toBeVisible();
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
    await expect.poll(() => readText(noteFile(vault, "넓은그림.html")), { timeout: 6000 }).not.toContain("data-width");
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
    await expect(viewer.getByText("측정 순서")).toBeVisible();
    const large = await viewer.locator(".viewer-diagram svg").boundingBox();
    expect(large?.width ?? 0).toBeGreaterThan((inNote?.width ?? 0) * 1.5);
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);

    await card.hover();
    await page.getByRole("button", { name: "크게 보기" }).click();
    await viewer.getByRole("button", { name: "편집" }).click();
    await expect(viewer).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "다이어그램 편집" })).toBeVisible();
    await finishEditing(page);
  });

  test("다이어그램을 우클릭해 이미지로 복사를 고르면 흰 바탕 그림이 클립보드에 들어간다", async ({ page }) => {
    await seedDiagramNote(page, "그림 복사", SMALL_NOTE);
    await openNote(page, "그림 복사");
    const frame = page.locator(".diagram-frame");
    await frame.locator("svg").waitFor();
    const shown = await frame.locator("svg").evaluate((svg) => (svg as SVGSVGElement).viewBox.baseVal.width);
    await frame.click({ button: "right" });
    await expect(page.getByRole("menuitem")).toHaveText(["ID 복사", "이미지로 복사"]);
    await expect(page.locator(".context-menu-separator")).toHaveCount(1);
    await page.getByRole("menuitem", { name: "이미지로 복사" }).click();
    await expect(statusBar(page)).toContainText("이미지를 복사했습니다.");
    const shots = process.env["SHOTS"];
    const image = await clipboardImage(page, shots === undefined ? undefined : join(shots, "diagram-copy.png"));
    // 여백 16px 을 두고 2배로 그린다
    expect(image).toMatchObject({ width: Math.ceil((shown + 32) * 2), corner: "#ffffff", drawn: true });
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
    expect(html).toContain("<figcaption>측정 순서</figcaption>");

    await exportAs(page, "상태", /PDF/);
    await expect(statusBar(page)).toContainText("상태.pdf 파일로 내보냈습니다.", { timeout: 30000 });

    await exportAs(page, "상태", /마크다운/);
    await expect(statusBar(page)).toContainText("상태.md 파일로 내보냈습니다.", { timeout: 20000 });
    const markdown = await readFile(join(exportFolder(vault), "상태.md"), "utf8");
    expect(markdown).toContain("```mermaid\nsequenceDiagram\n");
    expect(markdown).toContain("M->>S: 타이머 인터럽트");

    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.keyboard.type("타이머 인터럽트");
    await expect(page.locator(".search-panel")).toContainText("상태", { timeout: 6000 });
  });


  test("패킷: 필드를 누르면 필드 창에서 크기를 바꾸고, 넣고, 옮기고, 지우며 범위는 앱이 다시 매긴다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '프레임');");
    await openNote(page, "프레임");
    await insertKind(page, /패킷/);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByRole("button", { name: "코드" }).click();
    const code = dialog.getByRole("textbox", { name: "Mermaid 코드" });
    const block = dialog.locator('.diagram-canvas rect.packetBlock[data-mw-entity]').nth(1);
    await expect(block).toBeVisible();
    await clickCenter(page, block);
    const panel = dialog.getByRole("group", { name: "필드" });
    await expect(panel.getByRole("textbox", { name: "이름" })).toHaveValue("길이");
    // 필드 창은 고른 칸 바로 아래에 뜬다
    await expect
      .poll(async () => {
        const blockBox = (await block.boundingBox())!;
        const panelBox = (await panel.boundingBox())!;
        return Math.abs(panelBox.y - (blockBox.y + blockBox.height)) < 30 || Math.abs(blockBox.y - (panelBox.y + panelBox.height)) < 30;
      })
      .toBe(true);
    const size = panel.getByRole("spinbutton", { name: "크기" });
    await size.fill("2");
    await size.press("Enter");
    await expect(code).toHaveValue(/ {2}1-2: "길이"\n {2}3: "명령"\n {2}4-13: "데이터"\n {2}14-15: "CRC"\n {2}16: "ETX"/);
    await panel.getByRole("button", { name: "뒤에 필드 넣기" }).click();
    await expect(code).toHaveValue(/ {2}1-2: "길이"\n {2}3-4: "새 필드"\n {2}5: "명령"/);
    await expect(panel.getByRole("textbox", { name: "이름" })).toHaveValue("새 필드");
    await page.keyboard.press("Alt+ArrowDown");
    await expect(code).toHaveValue(/ {2}3: "명령"\n {2}4-5: "새 필드"\n {2}6-15: "데이터"/);
    await page.keyboard.press("Delete");
    await expect(code).toHaveValue(/ {2}3: "명령"\n {2}4-13: "데이터"/);
    await expect(code).not.toHaveValue(/새 필드/);
    // 왼쪽 막대의 필드 넣기는 마지막 필드 뒤에 이어지는 범위로 넣는다
    await dialog.getByRole("button", { name: "필드 넣기", exact: true }).click();
    await expect(code).toHaveValue(/ {2}16: "ETX"\n {2}17: "새 필드"$/);
    await finishEditing(page);
    await expect.poll(() => readText(noteFile(vault, "프레임.html")), { timeout: 6000 }).toMatch(/<figure data-diagram="mermaid"[\s\S]*1-2: "길이"[\s\S]*17: "새 필드"/);
  });

  test("레지스터: 비트를 끌어 필드를 만들고(있던 필드는 덮어쓴다) 이름·비트 자리·접근을 고치며, 지우면 예약 비트로 돌아가고 이름을 치면 필드로 돌아오며, 폭을 바꾸고, 고른 필드의 코드를 강조하며, 빈 곳을 누르면 고르기를 풀고, WaveDrom 코드로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '레지스터');");
    await openNote(page, "레지스터");
    await insertKind(page, /레지스터/);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    const code = dialog.getByRole("textbox", { name: "WaveDrom 코드" });
    await expect(dialog.getByRole("button", { name: "코드" })).toHaveCount(0);
    const panel = dialog.getByRole("group", { name: "필드" });
    const bit = (n: number) => dialog.locator(`rect.register-bit[data-bit="${n}"]`);

    // 접근 글자 줄을 눌러도 그 필드가 골라지고, 필드 창은 필드 바로 아래에 뜬다
    // 그림은 처음에 한 번 더 그려질 수 있어 자리가 잡힐 때까지 기다린다
    let firstBox: { x: number; y: number; width: number; height: number } | null = null;
    await expect.poll(async () => (firstBox = await bit(1).boundingBox()) !== null).toBe(true);
    const box = firstBox!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4);
    await expect(panel.getByRole("textbox", { name: "이름" })).toHaveValue("MODE");
    await expect(panel.getByRole("combobox", { name: "접근" })).toBeFocused();
    const panelBox = (await panel.boundingBox())!;
    expect(panelBox.y).toBeGreaterThan(box.y);
    expect(panelBox.y - (box.y + box.height)).toBeLessThan(40);

    // 비트 자리를 바꾸고, 다른 필드와 겹치면 들어가지 않는다
    const high = panel.getByRole("spinbutton", { name: "높은 비트" });
    await high.fill("3");
    await high.press("Enter");
    await expect(code).toHaveValue(/\{name: 'MODE', bits: 3, attr: 'RW'\}/);
    const low = panel.getByRole("spinbutton", { name: "낮은 비트" });
    await low.fill("0");
    await low.press("Enter");
    await expect(low).toHaveAttribute("aria-invalid", "true");
    await low.press("Escape");

    // 접근은 화살표로 추천 목록을 열고 닫으며, 직접 칠 수도 있다
    const access = panel.getByRole("combobox", { name: "접근" });
    const toggle = panel.getByRole("button", { name: "접근" });
    await toggle.click();
    await expect(panel.getByRole("listbox", { name: "접근" })).toBeVisible();
    await toggle.click();
    await expect(panel.getByRole("listbox", { name: "접근" })).toHaveCount(0);
    await toggle.click();
    await panel.getByRole("option", { name: "W1C" }).click();
    await expect(code).toHaveValue(/\{name: 'MODE', bits: 3, attr: 'W1C'\}/);
    await access.fill("R/W1C");
    await access.press("Enter");
    await expect(code).toHaveValue(/\{name: 'MODE', bits: 3, attr: 'R\/W1C'\}/);
    await expect(dialog.locator(".diagram-code-backdrop mark")).toHaveText("{name: 'MODE', bits: 3, attr: 'R/W1C'}");

    // 지우면 그 자리는 고른 채 예약 비트가 되고 다른 필드 자리는 그대로다. 이름을 치면 필드로 돌아온다
    await panel.getByRole("button", { name: "필드 지우기" }).click();
    await expect(code).toHaveValue(/\{name: 'EN', bits: 1, attr: 'RW'\},\n {2}\{bits: 3\},\n {2}\{bits: 2\},\n {2}\{name: 'IRQ'/);
    const name = panel.getByRole("textbox", { name: "이름" });
    await expect(name).toHaveAttribute("placeholder", "Reserved");
    await name.fill("MODE");
    await name.press("Enter");
    await expect(code).toHaveValue(/\{name: 'EN', bits: 1, attr: 'RW'\},\n {2}\{name: 'MODE', bits: 3\},\n {2}\{bits: 2\}/);

    // 끌면 있던 필드를 덮어써 이름 없는 칸을 만들고 이름 칸에 들어간다. 걸친 필드는 줄어든다
    const from = (await bit(2).boundingBox())!;
    const to = (await bit(4).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 4 });
    await page.mouse.up();
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("");
    await page.keyboard.type("SPEED");
    await page.keyboard.press("Enter");
    await expect(code).toHaveValue(/\{name: 'EN', bits: 1, attr: 'RW'\},\n {2}\{name: 'MODE', bits: 1\},\n {2}\{name: 'SPEED', bits: 3\},\n {2}\{bits: 1\},\n {2}\{name: 'IRQ'/);

    // 폭을 16비트로 늘리면 맨 위가 예약 비트로 차고 두 줄로 그린다
    await dialog.getByRole("button", { name: "레지스터 폭" }).click();
    await page.getByRole("option", { name: "16비트" }).click();
    await expect(code).toHaveValue(/ {2}\{bits: 8\},\n\], config: \{hspace: 480\}\}$/);
    await expect(bit(15)).toHaveCount(1);
    // 넓힌 폭은 메뉴에서 다시 줄인다(폭 밖 필드를 지우는 것은 단위 시험이 본다)
    await dialog.getByRole("button", { name: "레지스터 폭" }).click();
    await page.getByRole("option", { name: "8비트" }).click();
    await expect(bit(15)).toHaveCount(0);
    await expect(code).toHaveValue(/\{name: 'SPEED', bits: 3\}/);

    // 필드를 누르면 이름 칸에 커서가 가서 바로 칠 수 있다
    await bit(0).click();
    await expect(panel).toBeVisible();
    await expect(name).toBeFocused();
    // 빈 곳을 누르면 치던 칸을 넣고 고른 필드를 푼다
    await name.fill("ENABLE");
    const stage = (await dialog.locator(".wavedrom-preview").boundingBox())!;
    await page.mouse.click(stage.x + 8, stage.y + 8);
    await expect(panel).toHaveCount(0);
    await expect(code).toHaveValue(/^\{reg: \[\n {2}\{name: 'ENABLE'/);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(code).toHaveValue(/^\{reg: \[\n {2}\{name: 'EN'/);

    // Esc 는 이름 칸에서 나오고, 고른 필드를 풀고, 물러날 것이 없으면 닫는다. 칸에서 나오면 Delete 로 필드를 지운다
    await bit(0).click();
    await expect(name).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(name).not.toBeFocused();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(code).toHaveValue(/^\{reg: \[\n {2}\{bits: 1\},/);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(code).toHaveValue(/^\{reg: \[\n {2}\{name: 'EN'/);
    await bit(0).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(editorBody(page).locator('figure[data-diagram="wavedrom"] .diagram-frame svg')).toBeVisible();
    await expect.poll(() => readText(noteFile(vault, "레지스터.html")), { timeout: 6000 }).toMatch(/<figure data-diagram="wavedrom"[\s\S]*<code data-lang="wavedrom">\{reg: \[[\s\S]*name: 'SPEED', bits: 3/);
  });

  test("타이밍: 코드로 쓰면 그림이 따라오고, 신호 이름·데이터 글자는 더블클릭해 고치며, 읽지 못하는 코드는 까닭을 보이고, 마크다운에는 SVG 그림과 ```wavedrom 으로 나간다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '파형');");
    await openNote(page, "파형");
    await insertKind(page, /타이밍/);
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    const code = dialog.getByRole("textbox", { name: "WaveDrom 코드" });
    await code.fill("{signal: [{name: 'SCK', wave: 'p...'}");
    await expect(dialog.getByRole("alert")).toContainText("이 코드는 그리지 못합니다");
    await code.fill("{signal: [{name: 'SCK', wave: 'p...'}, {name: 'CS', wave: '1.0.'}, {name: 'SDA', wave: 'x3.x', data: ['ADDR']}]}");
    await expect(dialog.getByRole("alert")).toHaveCount(0);

    // 신호 이름과 데이터 글자는 더블클릭해 그 자리에서 고친다. Enter·빈 곳 누르기로 넣고 Esc 로 버린다
    await expect(dialog.locator(".wavedrom-hint")).toBeVisible();
    const drawing = dialog.locator(".wavedrom-picture svg");
    const editor = dialog.getByRole("textbox", { name: "글자 고치기" });
    await drawing.locator("text", { hasText: /^CS$/ }).dblclick();
    await expect(editor).toHaveValue("CS");
    await editor.fill("nCS");
    await editor.press("Enter");
    await expect(code).toHaveValue("{signal: [{name: 'SCK', wave: 'p...'}, {name: 'nCS', wave: '1.0.'}, {name: 'SDA', wave: 'x3.x', data: ['ADDR']}]}");
    await drawing.locator("text", { hasText: /^ADDR$/ }).dblclick();
    await editor.fill("REG");
    const stage = (await dialog.locator(".wavedrom-preview").boundingBox())!;
    await page.mouse.click(stage.x + 8, stage.y + 8);
    await expect(code).toHaveValue(/data: \['REG'\]/);
    await drawing.locator("text", { hasText: /^SCK$/ }).dblclick();
    await editor.fill("XX");
    await editor.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(code).toHaveValue(/name: 'SCK'/);
    await expect(dialog.locator(".wavedrom-picture svg")).toContainText("SDA");
    await finishEditing(page);
    await expect(editorBody(page).locator('figure[data-diagram="wavedrom"] .diagram-frame svg')).toContainText("REG");

    await exportAs(page, "파형", /마크다운/);
    await expect(statusBar(page)).toContainText("파형.md 파일로 내보냈습니다.", { timeout: 20000 });
    const markdown = await readFile(join(exportFolder(vault), "파형.md"), "utf8");
    const picture = /!\[\]\(<?(파형\.assets\/dg_[0-9a-f]{12}\.svg)>?\)\n\n```wavedrom\n\{signal:/.exec(markdown);
    expect(picture).not.toBeNull();
    const svg = await readFile(join(exportFolder(vault), picture?.[1] ?? ""), "utf8");
    expect(svg).toMatch(/^<\?xml[^>]*>\n<svg[^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain("SDA");
  });
});
