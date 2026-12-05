import { editorBody, expect, openNote, seed, test, typeAtEnd } from "./app.js";

test.describe("노트 안 찾기", () => {
  test("Ctrl+F 로 열면 맞는 곳을 모두 칠하고, Enter·Shift+Enter 로 오가고, Esc 로 닫으면 그 자리를 고른다", async ({ page }) => {
    await seed(page, "await v.createNote('', '찾기');");
    await openNote(page, "찾기");
    await typeAtEnd(page, "버스 하나, **버스** 둘, 마지막 버스");
    await page.keyboard.press("ControlOrMeta+f");
    const input = page.getByRole("textbox", { name: "이 노트에서 찾을 말" });
    await expect(input).toBeFocused();
    await input.fill("버스");
    await expect(editorBody(page).locator(".find-match")).toHaveCount(3);
    const count = page.locator(".find-count");
    await expect(count).toHaveText("1/3");
    await input.press("Enter");
    await expect(count).toHaveText("2/3");
    await input.press("Shift+Enter");
    await input.press("Shift+Enter");
    await expect(count).toHaveText("3/3");
    await input.fill("없는말");
    await expect(count).toHaveText("결과 없음");
    await input.fill("마지막");
    await input.press("Escape");
    await expect(page.locator(".find-bar")).toHaveCount(0);
    await expect(editorBody(page).locator(".find-match")).toHaveCount(0);
    await page.keyboard.type("끝");
    await expect(editorBody(page)).toContainText("끝 버스");
  });
});

test.describe("노트 안 바꾸기", () => {
  test("Ctrl+H 로 바꾸기 줄을 열고, 하나 바꾸기·모두 바꾸기, 모두 바꾸기는 Ctrl+Z 한 번에 돌아온다", async ({ page }) => {
    await seed(page, "await v.createNote('', '바꾸기');");
    await openNote(page, "바꾸기");
    await typeAtEnd(page, "foo 하나 foo 둘 foo 셋");
    await page.keyboard.press("ControlOrMeta+h");
    await page.getByRole("textbox", { name: "이 노트에서 찾을 말" }).fill("foo");
    const replacement = page.getByRole("textbox", { name: "바꿀 말" });
    await replacement.fill("bar");
    await replacement.press("Enter");
    await expect(editorBody(page)).toContainText("bar 하나 foo 둘 foo 셋");
    await page.getByRole("button", { name: "모두 바꾸기" }).click();
    await expect(editorBody(page)).toContainText("bar 하나 bar 둘 bar 셋");
    await page.getByRole("button", { name: "찾기 닫기" }).click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorBody(page)).toContainText("bar 하나 foo 둘 foo 셋");
  });
});

test.describe("뒤로·앞으로", () => {
  test("Alt+← 로 앞서 본 노트로, Alt+→ 로 다시 돌아온다", async ({ page }) => {
    await seed(page, "await v.createNote('', '첫째'); await v.createNote('', '둘째'); await v.createNote('', '셋째');");
    await openNote(page, "첫째");
    await openNote(page, "둘째");
    await openNote(page, "셋째");
    const title = page.getByRole("textbox", { name: "노트 제목" });
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(title).toHaveValue("둘째");
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(title).toHaveValue("첫째");
    await page.keyboard.press("Alt+ArrowRight");
    await expect(title).toHaveValue("둘째");
  });
});

test.describe("단축키 목록", () => {
  test("Ctrl+/ 로 열면 묶음별 단축키가 보이고 Esc 로 닫는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '메모');");
    await openNote(page, "메모");
    await page.keyboard.press("ControlOrMeta+/");
    const sheet = page.getByRole("dialog", { name: "단축키" });
    await expect(sheet.getByRole("heading", { name: "탐색" })).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "서식" })).toBeVisible();
    await expect(sheet).toContainText("모든 노트에서 찾기");
    await expect(sheet).toContainText("이 노트에서 찾기");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });
});
