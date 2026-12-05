import { editorBody, expect, openNote, seed, test } from "./app.js";

test.describe("빠른 열기와 명령 팔레트", () => {
  test("Ctrl+P 는 노트만 보이고, 이름 세 글자로 목표 노트가 맨 위에 와서 Enter 로 연다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '펌웨어'); await v.createNote('펌웨어', 'I2C 버스 복구 루틴'); await v.createNote('', '버스 아비터'); await v.createNote('', 'WSL 설치');");
    await page.keyboard.press("ControlOrMeta+P");
    const palette = page.getByRole("dialog", { name: "빠른 열기" });
    await expect(palette.getByRole("textbox")).toBeFocused();
    await page.keyboard.type("I2C");
    await expect(palette.getByRole("option").first()).toContainText("I2C 버스 복구 루틴");
    await expect(palette.getByRole("option").first()).toContainText("펌웨어");
    await page.keyboard.press("Enter");
    await expect(palette).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("I2C 버스 복구 루틴");
  });

  test("Ctrl+Shift+P 는 명령만 보이고 단축키를 함께 보인다, > 를 지우면 노트 모드", async ({ page }) => {
    await seed(page, "await v.createNote('', '메모');");
    await openNote(page, "메모");
    await page.keyboard.press("ControlOrMeta+Shift+P");
    const palette = page.getByRole("dialog", { name: "명령 팔레트" });
    await expect(palette.getByRole("textbox")).toHaveValue(">");
    await page.keyboard.type("굵게");
    await expect(palette.getByRole("option")).toHaveCount(1);
    await expect(palette.getByRole("option").locator("kbd")).toHaveText([process.platform === "darwin" ? "⌘" : "Ctrl", "B"]);
    await expect(palette.getByRole("option", { name: /메모/ })).toHaveCount(0);

    await palette.getByRole("textbox").fill("");
    await expect(page.getByRole("dialog", { name: "빠른 열기" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "빠른 열기" }).getByRole("option")).toHaveText([/메모/]);
  });

  test("팔레트에서 실행한 편집기 명령은 편집기에 바로 적용된다", async ({ page }) => {
    await seed(page, "await v.createNote('', '명령');");
    await openNote(page, "명령");
    await editorBody(page).click();
    await page.keyboard.type("큰 제목");
    await page.keyboard.press("ControlOrMeta+Shift+P");
    await page.keyboard.type("제목 2");
    await page.keyboard.press("Enter");
    await expect(editorBody(page).locator("h3")).toHaveText("큰 제목");
    await page.keyboard.type("!");
    await expect(editorBody(page).locator("h3")).toHaveText("큰 제목!");
  });

  test("명령 팔레트에 앱 기능이 모두 있다", async ({ page }) => {
    await seed(page, "await v.createNote('', '메모');");
    await openNote(page, "메모");
    await page.keyboard.press("ControlOrMeta+Shift+P");
    const titles = await page.getByRole("dialog", { name: "명령 팔레트" }).getByRole("option").locator(".palette-title").allTextContents();
    for (const title of ["빠른 열기", "모든 노트에서 찾기", "새 노트", "새 폴더", "설정", "검색 색인 다시 만들기", "굵게", "링크", "마크다운으로 복사", "넣기: 코드블록", "넣기: 콜아웃", "넣기: 각주", "문단 스타일: 본문"]) {
      expect(titles).toContain(title);
    }
  });
});
