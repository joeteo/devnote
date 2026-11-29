import { editorBody, expect, openNote, seed, test } from "./app.js";

test.describe("설정", () => {
  test("상단 바 톱니바퀴로 열어 테마·글자 크기·글꼴을 바꾸면 바로 적용되고, 다시 켜도 남는다", async ({ app, page }) => {
    await seed(page, "await v.createNote('', '보기');");
    await openNote(page, "보기");
    await editorBody(page).click();
    await page.keyboard.insertText("본문 글");

    await page.getByRole("button", { name: "설정" }).click();
    const dialog = page.getByRole("dialog", { name: "설정" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("radio", { name: "다크" }).click();
    await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe("dark");
    // Playwright 의 화면 흉내를 풀고 실제 OS·앱 테마를 본다
    await page.emulateMedia({ colorScheme: null });
    await expect.poll(() => page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)).toBe(true);

    await dialog.getByRole("radio", { name: "18" }).click();
    await expect(editorBody(page)).toHaveCSS("font-size", "18px");

    await dialog.getByRole("option", { name: "Noto Serif KR" }).click();
    await expect(editorBody(page)).toHaveCSS("font-family", /Noto Serif KR/);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // 다시 열어도 남는다
    await page.evaluate("location.reload()");
    await openNote(page, "보기");
    await expect(editorBody(page)).toHaveCSS("font-size", "18px");
    await expect(editorBody(page)).toHaveCSS("font-family", /Noto Serif KR/);
  });

  test("툴바에 글꼴·글자 크기 선택이 없다", async ({ page }) => {
    await seed(page, "await v.createNote('', '툴바');");
    await openNote(page, "툴바");
    await expect(page.getByRole("button", { name: "글꼴" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "글자 크기" })).toHaveCount(0);
  });
});
