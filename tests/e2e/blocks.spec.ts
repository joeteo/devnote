import { editorBody, expect, noteFile, openNote, readText, seed, test, typeAtEnd } from "./app.js";

test.describe("블록 삽입", () => {
  test("/ 를 치면 메뉴가 뜨고, 이어 친 글자로 걸러 Enter 로 넣는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '슬래시');");
    await openNote(page, "슬래시");
    await typeAtEnd(page, "위");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");

    const menu = page.getByRole("listbox", { name: "블록 삽입" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("option")).toHaveCount(2);
    await page.keyboard.type("구분");
    await expect(menu.getByRole("option")).toHaveCount(1);
    await page.keyboard.press("Enter");

    await expect(menu).toHaveCount(0);
    await expect(editorBody(page).locator("hr")).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "슬래시.html")), { timeout: 6000 }).toContain("<hr>");
  });

  test("Esc 로 메뉴를 닫으면 친 글자가 그대로 남는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '닫기');");
    await openNote(page, "닫기");
    await typeAtEnd(page, "/인");
    await expect(page.getByRole("listbox", { name: "블록 삽입" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox", { name: "블록 삽입" })).toHaveCount(0);
    await expect(editorBody(page)).toHaveText("/인");
  });

  test("툴바 + 삽입은 글이 있는 줄 아래에 같은 메뉴를 연다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '삽입');");
    await openNote(page, "삽입");
    await typeAtEnd(page, "앞 문단");
    await page.getByRole("button", { name: "삽입" }).click();

    const menu = page.getByRole("listbox", { name: "블록 삽입" });
    await menu.getByRole("option", { name: /인용/ }).click();
    await page.keyboard.insertText("옮겨 온 문장");
    await expect.poll(() => readText(noteFile(vault, "삽입.html")), { timeout: 6000 }).toContain(
      "<p>앞 문단</p>\n  <blockquote>\n    <p>옮겨 온 문장</p>\n  </blockquote>",
    );
  });
});

test.describe("입력 편의", () => {
  test("# 은 제목 1, ## 은 제목 2, > 는 인용, --- 는 구분선이 된다", async ({ page }) => {
    await seed(page, "await v.createNote('', '마크다운');");
    await openNote(page, "마크다운");
    await editorBody(page).click();
    await page.keyboard.type("# 큰 제목");
    await page.keyboard.press("Enter");
    await page.keyboard.type("## 중간 제목");
    await page.keyboard.press("Enter");
    await page.keyboard.type("> 인용문");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("---");

    await expect(editorBody(page).locator("h2")).toHaveText("큰 제목");
    await expect(editorBody(page).locator("h3")).toHaveText("중간 제목");
    await expect(editorBody(page).locator("blockquote")).toHaveText("인용문");
    await expect(editorBody(page).locator("hr")).toHaveCount(1);
  });
});
