import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, test, typeAtEnd } from "./app.js";

test.describe("문단 스타일", () => {
  test("제목 1 을 고르면 h2 로, 본문을 고르면 p 로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '스타일');");
    await openNote(page, "스타일");
    await typeAtEnd(page, "큰 제목");

    const style = page.getByRole("button", { name: "문단 스타일" });
    await expect(style).toHaveText("본문");
    await style.click();
    await page.getByRole("menuitemradio", { name: /제목 1/ }).click();
    await expect(style).toHaveText("제목 1");
    await expect(editorBody(page).locator("h2")).toHaveText("큰 제목");
    await expect.poll(() => readText(noteFile(vault, "스타일.html")), { timeout: 6000 }).toContain("<h2>큰 제목</h2>");

    await style.click();
    await page.getByRole("menuitemradio", { name: /본문/ }).click();
    await expect(style).toHaveText("본문");
    await expect.poll(() => readText(noteFile(vault, "스타일.html")), { timeout: 6000 }).toContain("<p>큰 제목</p>");
  });

  test("단축키는 보이는 이름을 따른다 — Ctrl+Alt+2 는 제목 2", async ({ page }) => {
    await seed(page, "await v.createNote('', '단축키');");
    await openNote(page, "단축키");
    await typeAtEnd(page, "중간 제목");
    await page.keyboard.press("Control+Alt+2");
    await expect(editorBody(page).locator("h3")).toHaveText("중간 제목");
    await expect(page.getByRole("button", { name: "문단 스타일" })).toHaveText("제목 2");
    await page.keyboard.press("Control+Alt+0");
    await expect(editorBody(page).locator("p")).toHaveText("중간 제목");
  });
});

test.describe("글꼴", () => {
  test("실제 글꼴 이름을 보이고 기본은 Pretendard 다", async ({ page }) => {
    await seed(page, "await v.createNote('', '글꼴');");
    await openNote(page, "글꼴");
    const font = page.getByRole("button", { name: "글꼴" });
    await expect(font).toHaveText("Pretendard");
    await font.click();
    const panel = page.locator(".toolbar-panel");
    await expect(panel.getByRole("button")).toHaveText(["Pretendard", "Noto Serif KR", "D2Coding"]);
    await expect(statusBar(page)).toHaveCount(0);
  });
});
