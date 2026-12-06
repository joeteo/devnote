import { editorBody, expect, noteFile, openNote, readText, seed, test, typeAtEnd } from "./app.js";

test.describe("수식", () => {
  test("$…$ 를 닫으면 문장 안 수식이 되고 data-math 로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '옴');");
    await openNote(page, "옴");
    await typeAtEnd(page, "전류는 ");
    await page.keyboard.type("$I = V/R$");
    await page.keyboard.type(" 로 구합니다");

    await expect(editorBody(page).locator(".math-inline .katex")).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "옴.html")), { timeout: 6000 }).toContain(
      '<p>전류는 <span data-math="I = V/R"></span> 로 구합니다</p>',
    );
  });

  test("금액처럼 $ 뒤에 공백이 오면 수식으로 바꾸지 않는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '금액');");
    await openNote(page, "금액");
    await typeAtEnd(page, "가격은 ");
    await page.keyboard.type("$5 와 $");
    await expect(editorBody(page).locator(".math-inline")).toHaveCount(0);
  });

  test("한 줄에 $$…$$ 를 치면 수식 블록이 되고, 누르면 고칠 수 있다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '블록');");
    await openNote(page, "블록");
    await editorBody(page).click();
    await page.keyboard.type("$$E = mc^2$$");
    const block = editorBody(page).locator(".math-block");
    await expect(block.locator(".katex-display")).toHaveCount(1);
    // 다 친 수식은 골라 두지 않고 다음 줄에서 이어 쓴다
    await expect(block).not.toHaveClass(/ProseMirror-selectednode/);
    await page.keyboard.type("다음 줄");
    await expect(editorBody(page).locator(".math-block + p")).toHaveText("다음 줄");

    await block.click();
    const input = page.getByRole("textbox", { name: "LaTeX" });
    await expect(input).toHaveValue("E = mc^2");
    await input.fill("E = mc^3");
    await input.press("Enter");
    await expect.poll(() => readText(noteFile(vault, "블록.html")), { timeout: 6000 }).toContain('<div data-math="E = mc^3"></div>');
  });

  test("입력창은 스크롤을 따라가고, 수식이 화면 밖으로 나가면 숨는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '스크롤');");
    await openNote(page, "스크롤");
    await editorBody(page).click();
    await page.keyboard.type("$$x^2$$");
    for (let line = 0; line < 40; line += 1) {
      await page.keyboard.press("Enter");
      await page.keyboard.type("줄");
    }
    const block = editorBody(page).locator(".math-block");
    await block.click();
    const popover = page.getByRole("dialog", { name: "수식" });
    await expect(popover).toBeVisible();
    const gap = async (): Promise<number> => ((await popover.boundingBox())?.y ?? 0) - ((await block.boundingBox())?.y ?? 0);
    const before = await gap();
    await page.locator(".editor-scroll").evaluate((element) => element.scrollBy(0, 60));
    await expect.poll(gap).toBeCloseTo(before, 0);
    await page.locator(".editor-scroll").evaluate((element) => element.scrollBy(0, 2000));
    await expect(popover).toBeHidden();
    await page.locator(".editor-scroll").evaluate((element) => element.scrollTo(0, 0));
    await expect(popover).toBeVisible();
  });

  test("/ 메뉴로 빈 수식 블록을 넣으면 입력창이 열리고, 비워 두고 닫으면 지워진다", async ({ page }) => {
    await seed(page, "await v.createNote('', '빈 수식');");
    await openNote(page, "빈 수식");
    await editorBody(page).click();
    await page.keyboard.type("/수식");
    await page.keyboard.press("Enter");
    const input = page.getByRole("textbox", { name: "LaTeX" });
    await expect(input).toBeFocused();
    await input.press("Enter");
    await expect(editorBody(page).locator(".math-block")).toHaveCount(0);
  });
});
