import type { Page } from "@playwright/test";
import { editorBody, expect, noteFile, openNote, readText, seed, test } from "./app.js";

/** 클립보드 붙여넣기. vscode 를 주면 VS Code 처럼 언어 정보를 함께 넣는다 */
async function pasteCode(page: Page, text: string, vscode?: string): Promise<void> {
  await page.evaluate(
    ({ text, vscode }) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      if (vscode !== undefined) data.setData("vscode-editor-data", JSON.stringify({ version: 1, mode: vscode }));
      const target = document.activeElement ?? document.body;
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    },
    { text, vscode },
  );
}

async function newCodeBlock(page: Page, title: string): Promise<void> {
  await seed(page, `await v.createNote('', '${title}');`);
  await openNote(page, title);
  await editorBody(page).click();
  await page.keyboard.type("/코드");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "코드 언어" })).toHaveText("Bash");
}

const C_FUNCTION = "static void led_on(void)\n{\n    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_5, GPIO_PIN_SET);\n}";

test.describe("코드블록 언어 감지", () => {
  test("빈 Bash 코드블록에 C 함수를 붙이면 C 가 되고, Ctrl+Z 는 언어부터 되돌린다", async ({ page, vault }) => {
    await newCodeBlock(page, "감지");
    await pasteCode(page, C_FUNCTION);
    const language = page.getByRole("button", { name: "코드 언어" });
    const code = editorBody(page).locator("pre");
    await expect(language).toHaveText("C");
    await expect(code).toContainText("HAL_GPIO_WritePin");
    await expect.poll(() => readText(noteFile(vault, "감지.html")), { timeout: 6000 }).toContain('<code data-lang="c">static void led_on');
    await page.keyboard.press("ControlOrMeta+z");
    await expect(language).toHaveText("Bash");
    await expect(code).toContainText("HAL_GPIO_WritePin");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorBody(page)).not.toContainText("HAL_GPIO_WritePin");
  });

  test("사람이 고른 언어는 붙여 넣어도 그대로다", async ({ page }) => {
    await newCodeBlock(page, "고른 언어");
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await expect(page.getByRole("searchbox", { name: "코드 언어 찾기" })).toBeFocused();
    await page.keyboard.type("pyth");
    await page.keyboard.press("Enter");
    const language = page.getByRole("button", { name: "코드 언어" });
    await expect(language).toHaveText("Python");
    await editorBody(page).locator("pre").click();
    await pasteCode(page, C_FUNCTION);
    await expect(editorBody(page).locator("pre")).toContainText("HAL_GPIO_WritePin");
    await expect(language).toHaveText("Python");
  });

  test("내용이 있는 코드블록에 붙이면 언어를 바꾸지 않는다", async ({ page }) => {
    await newCodeBlock(page, "내용 있음");
    await page.keyboard.insertText("make flash");
    await page.keyboard.press("Enter");
    await pasteCode(page, C_FUNCTION);
    await expect(editorBody(page).locator("pre")).toContainText("HAL_GPIO_WritePin");
    await expect(page.getByRole("button", { name: "코드 언어" })).toHaveText("Bash");
  });

  test("VS Code 에서 복사한 코드는 그 언어를 쓴다(shellscript 는 Bash)", async ({ page }) => {
    await newCodeBlock(page, "VS Code");
    await pasteCode(page, "x = 1", "c");
    const language = page.getByRole("button", { name: "코드 언어" });
    await expect(language).toHaveText("C");
    await expect(editorBody(page).locator("pre")).toHaveText("x = 1");

  });

  test("코드블록 밖에 VS Code 코드를 붙이면 그 언어의 코드블록이 된다(shellscript 는 Bash)", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '밖');");
    await openNote(page, "밖");
    await editorBody(page).click();
    await pasteCode(page, "ls -al", "shellscript");
    await expect(page.getByRole("button", { name: "코드 언어" })).toHaveText("Bash");
    await expect.poll(() => readText(noteFile(vault, "밖.html")), { timeout: 6000 }).toContain('<code data-lang="bash">ls -al</code>');
  });
});
