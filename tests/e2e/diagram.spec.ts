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

/** 다이어그램 하나가 든 노트를 만든다 */
async function seedDiagramNote(page: Page, title: string): Promise<void> {
  await seed(
    page,
    `const r = await v.createNote('', '${title}'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id="' + n.id + '"><h1>${title}</h1><p>상태머신</p><figure data-diagram="mermaid"><pre><code data-lang="mermaid">${STATE_NOTE.replace(/-->/g, "--&gt;")}</code></pre><figcaption>측정 상태</figcaption></figure></article>');`,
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
    await expect(dialog.getByText("주변장치 초기화", { exact: true }).first()).toBeVisible();
    await dialog.getByText("주변장치 초기화", { exact: true }).first().dblclick();
    await page.keyboard.press("Control+A");
    await composeKorean(page, "클럭 초기화");
    await page.keyboard.press("Enter");
    await expect(dialog.getByText("클럭 초기화", { exact: true }).first()).toBeVisible();

    await dialog.getByText("오류 LED 점등", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "강조 빨강" }).click();

    const from = await dialog.getByText("측정 시작", { exact: true }).first().boundingBox();
    const to = await dialog.getByText("전원 인가", { exact: true }).first().boundingBox();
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
    await seed(page, "await v.createNote('', '블록');");
    await openNote(page, "블록");
    await editorBody(page).click();
    await page.keyboard.type("/다이어그램");
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: /블록/ }).click();
    const dialog = page.getByRole("dialog", { name: "다이어그램 편집" });
    await dialog.getByText("부트로더", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "강조 초록" }).click();
    await page.keyboard.press("Control+Enter");
    await expect.poll(() => readText(noteFile(vault, "블록.html")), { timeout: 6000 }).toContain("style B0 fill:#DCFCE7,stroke:#22C55E");
    expect(await readText(noteFile(vault, "블록.html"))).not.toContain("style A0");
  });
});
