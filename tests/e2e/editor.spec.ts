import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, test, typeAtEnd } from "./app.js";

test.describe("문단 스타일", () => {
  test("제목 1 을 누르면 h2 로, 본문을 누르면 p 로 저장되고 지금 스타일이 눌려 보인다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '스타일');");
    await openNote(page, "스타일");
    await typeAtEnd(page, "큰 제목");

    const styles = page.getByRole("radiogroup", { name: "문단 스타일" });
    await expect(styles.getByRole("radio", { checked: true })).toHaveText("본문");
    await styles.getByRole("radio", { name: "제목 1" }).click();
    await expect(styles.getByRole("radio", { checked: true })).toHaveText("제목 1");
    await expect(editorBody(page).locator("h2")).toHaveText("큰 제목");
    await expect.poll(() => readText(noteFile(vault, "스타일.html")), { timeout: 6000 }).toContain("<h2>큰 제목</h2>");

    await styles.getByRole("radio", { name: "본문" }).click();
    await expect.poll(() => readText(noteFile(vault, "스타일.html")), { timeout: 6000 }).toContain("<p>큰 제목</p>");
  });

  test("단축키는 보이는 이름을 따른다 — Ctrl+Shift+2 는 제목 2, Ctrl+Shift+4 는 본문", async ({ page }) => {
    await seed(page, "await v.createNote('', '단축키');");
    await openNote(page, "단축키");
    await typeAtEnd(page, "중간 제목");
    await page.keyboard.press("Control+Shift+2");
    await expect(editorBody(page).locator("h3")).toHaveText("중간 제목");
    const styles = page.getByRole("radiogroup", { name: "문단 스타일" });
    await expect(styles.getByRole("radio", { checked: true })).toHaveText("제목 2");
    await page.keyboard.press("Control+Shift+4");
    await expect(editorBody(page).locator("p")).toHaveText("중간 제목");
  });

  test("실제 키보드처럼 key 가 '!' 이거나 한글 입력기의 'Process' 여도 숫자 키 자리로 받는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '입력기');");
    await openNote(page, "입력기");
    await typeAtEnd(page, "제목");
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    await page.keyboard.press("!");
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await expect(editorBody(page).locator("h2")).toHaveText("제목");
    await editorBody(page).evaluate((element) => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "Process", code: "Digit3", keyCode: 229, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    await expect(editorBody(page).locator("h4")).toHaveText("제목");
  });
});

test.describe("정렬·인라인 코드·붙여넣기", () => {
  test("가운데 정렬하면 data-align 으로 저장되고, 왼쪽으로 돌리면 속성이 사라진다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '정렬');");
    const file = noteFile(vault, "정렬.html");
    await openNote(page, "정렬");
    await typeAtEnd(page, "가운데 글");

    await page.getByRole("button", { name: "정렬" }).click();
    await page.getByRole("button", { name: "가운데 정렬" }).click();
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain('<p data-align="center">가운데 글</p>');

    await page.keyboard.press("Control+Shift+L");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain("<p>가운데 글</p>");
  });

  test("인라인 코드 버튼은 선택한 글자를 code 로 감싼다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '코드');");
    await openNote(page, "코드");
    await typeAtEnd(page, "wsl");
    await page.keyboard.press("Shift+Home");
    await page.getByRole("button", { name: "인라인 코드" }).click();
    await expect(editorBody(page).locator("code")).toHaveText("wsl");
    await expect.poll(() => readText(noteFile(vault, "코드.html")), { timeout: 6000 }).toContain("<p><code>wsl</code></p>");
  });

  test("Ctrl+Shift+V 는 서식 없이 붙여넣는다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '붙여넣기');");
    await openNote(page, "붙여넣기");
    await editorBody(page).click();
    await app.evaluate(({ clipboard }) => clipboard.write({ html: "<p><strong>굵은</strong> 글</p>", text: "굵은 글" }));

    await page.keyboard.press("Control+Shift+V");
    await expect(editorBody(page)).toHaveText("굵은 글");
    await expect(editorBody(page).locator("strong")).toHaveCount(0);

    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+V");
    await expect(editorBody(page).locator("strong")).toHaveText("굵은");
    await expect.poll(() => readText(noteFile(vault, "붙여넣기.html")), { timeout: 6000 }).toContain("<p>굵은 글</p>");
  });
});

test.describe("색 고르기", () => {
  test("형광의 없음과 글자색의 기본색은 다른 색 칸과 같은 크기의 빗금 칸이다", async ({ page }) => {
    await seed(page, "await v.createNote('', '색');");
    await openNote(page, "색");
    await page.getByRole("button", { name: "형광" }).click();
    const none = page.getByRole("button", { name: "형광 없음" });
    await expect(none).toBeVisible();
    await expect(none).toHaveText("");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "글자색" }).click();
    await expect(page.getByRole("button", { name: "기본색" })).toHaveText("");
  });
});
