import { editorBody, expect, noteFile, openNote, readText, seed, test, typeAtEnd } from "./app.js";

test.describe("블록 손잡이", () => {
  test("+ 는 그 블록 아래에 / 메뉴를 연다", async ({ page }) => {
    await seed(page, "await v.createNote('', '손잡이');");
    await openNote(page, "손잡이");
    await typeAtEnd(page, "첫 문단");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("둘째 문단");

    await editorBody(page).locator("p").first().hover();
    await page.getByRole("button", { name: "블록 추가" }).click();
    const menu = page.getByRole("listbox", { name: "블록 삽입" });
    await expect(menu).toBeVisible();
    await menu.getByRole("option", { name: /구분선/ }).click();
    await expect(editorBody(page).locator(":scope > *")).toHaveCount(3);
    await expect(editorBody(page).locator(":scope > *").nth(1)).toHaveJSProperty("tagName", "HR");
  });

  test("점 손잡이를 끌어 블록을 옮긴다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '끌기');");
    await openNote(page, "끌기");
    await typeAtEnd(page, "하나");
    for (const text of ["둘", "셋"]) {
      await page.keyboard.press("Enter");
      await page.keyboard.insertText(text);
    }
    const paragraphs = editorBody(page).locator("p");
    await paragraphs.nth(0).hover();
    await expect(page.getByRole("button", { name: "블록 이동" })).toBeVisible();
    // Electron 에서는 OS 끌기 루프를 Playwright 가 몰 수 없어 끌기 이벤트를 직접 보낸다
    await page.evaluate(() => {
      const grip = document.querySelector<HTMLElement>('[aria-label="블록 이동"]');
      const last = document.querySelectorAll<HTMLElement>(".note-body .ProseMirror > p")[2];
      if (grip === null || last === undefined) throw new Error("끌 자리를 찾지 못했다");
      const rect = last.getBoundingClientRect();
      const point = { clientX: rect.left + 20, clientY: rect.bottom - 2 };
      const dataTransfer = new DataTransfer();
      grip.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer }));
      last.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer, ...point }));
      last.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer, ...point }));
      grip.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer }));
    });
    await expect(paragraphs).toHaveText(["둘", "셋", "하나"]);
    await expect.poll(() => readText(noteFile(vault, "끌기.html")), { timeout: 6000 }).toMatch(/<p>둘<\/p>\s*<p>셋<\/p>\s*<p>하나<\/p>/);
  });
});
