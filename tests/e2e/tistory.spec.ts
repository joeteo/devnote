import { editorBody, expect, openNote, seed, statusBar, test, typeAtEnd } from "./app.js";

test.describe("티스토리용 복사", () => {
  test("노트 전체를 고르고 우클릭하면 티스토리용으로 복사가 뜨고, 티스토리 표시를 담은 HTML 을 복사한다. 일부만 골랐으면 뜨지 않는다", async ({ app, page }) => {
    await seed(page, "await v.createNote('', '블로그');");
    await openNote(page, "블로그");
    await typeAtEnd(page, "부팅 순서");
    const paragraph = editorBody(page).locator("p", { hasText: "부팅 순서" });

    // 일부만 골랐을 때(더블클릭으로 낱말)는 메뉴가 없다
    await paragraph.dblclick();
    await paragraph.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "티스토리용으로 복사" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await paragraph.click();
    await page.keyboard.press("ControlOrMeta+a");
    await paragraph.click({ button: "right" });
    await expect(page.getByRole("menuitem")).toHaveText(["티스토리용으로 복사"]);
    await page.getByRole("menuitem", { name: "티스토리용으로 복사" }).click();

    await expect(statusBar(page)).toContainText("티스토리용으로 복사했습니다");
    // 붙여넣기 때 클립보드에 실린 HTML 을 읽는다
    await page.evaluate(() => {
      document.addEventListener("paste", (event) => document.body.setAttribute("data-pasted-html", event.clipboardData?.getData("text/html") ?? ""), { capture: true, once: true });
    });
    await paragraph.click();
    await page.keyboard.press("ControlOrMeta+v");
    await expect.poll(() => page.locator("body").getAttribute("data-pasted-html")).toContain('<p data-ke-size="size16">부팅 순서</p>');
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe("부팅 순서");
  });

  test.describe("영어 화면", () => {
    test.use({ language: "en" });

    test("영어 화면에서는 노트 전체를 골라 우클릭해도 티스토리용 복사가 없다", async ({ page }) => {
      await seed(page, "await v.createNote('', 'Blog');");
      await openNote(page, "Blog");
      await typeAtEnd(page, "Boot order");
      await page.keyboard.press("ControlOrMeta+a");
      await editorBody(page).locator("p", { hasText: "Boot order" }).click({ button: "right" });
      await expect(page.getByRole("menuitem", { name: "Copy for Tistory" })).toHaveCount(0);
    });
  });
});
