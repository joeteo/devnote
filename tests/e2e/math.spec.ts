import { caretKeys, editorBody, expect, noteFile, openNote, readText, seed, test, typeAtEnd } from "./app.js";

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

  test("수식 블록에서 Shift+Enter 는 수식 줄도 바꾸고, 입력칸은 줄만큼 길어진다. 문장 안 수식은 한 줄이다", async ({ page }) => {
    await seed(page, "await v.createNote('', '여러 줄');");
    await openNote(page, "여러 줄");
    await editorBody(page).click();
    await page.keyboard.type("$$a = 1$$");
    await editorBody(page).locator(".math-block").click();
    const input = page.getByRole("textbox", { name: "LaTeX" });
    await expect(input).toBeFocused();
    await expect(page.getByRole("dialog", { name: "수식" })).toContainText("Shift+Enter 줄바꿈");
    await input.press(caretKeys.documentEnd);
    const oneLine = (await input.boundingBox())?.height ?? 0;
    for (const line of ["b = 2", "c = 3", "d = 4"]) {
      await input.press("Shift+Enter");
      await input.pressSequentially(line);
    }
    await expect(input).toHaveValue("a = 1 \\\\\nb = 2 \\\\\nc = 3 \\\\\nd = 4");
    expect((await input.boundingBox())?.height ?? 0).toBeGreaterThan(oneLine);
    await input.press("Enter");
    const block = editorBody(page).locator(".math-block");
    await expect(block).toHaveAttribute("data-latex", "a = 1 \\\\\nb = 2 \\\\\nc = 3 \\\\\nd = 4");
    // 수식도 네 줄로 그려진다(줄 사이 세 곳)
    await expect(block.locator(".katex-display .katex-newline")).toHaveCount(3);

    await page.keyboard.type("문장 안 $x$");
    await editorBody(page).locator(".math-inline").click();
    const inline = page.getByRole("textbox", { name: "LaTeX" });
    await expect(page.getByRole("dialog", { name: "수식" })).not.toContainText("Shift+Enter");
    await inline.press("End");
    await inline.press("Shift+Enter");
    await expect(inline).toHaveValue("x");
  });
});
