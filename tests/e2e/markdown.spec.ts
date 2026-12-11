import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, test, typeAtEnd } from "./app.js";

test.describe("마크다운", () => {
  test("마크다운 글을 붙여 넣으면 서식으로 바뀐다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '붙여넣기');");
    await openNote(page, "붙여넣기");
    await editorBody(page).click();
    await app.evaluate(({ clipboard }) =>
      clipboard.writeText("## 설치\n\n- **WSL** 을 켭니다\n- 재부팅합니다\n\n```powershell\nwsl --install\n```\n\n> [!TIP]\n> 관리자 권한이 필요합니다"),
    );
    await page.keyboard.press("ControlOrMeta+v");

    await expect(editorBody(page).locator("h3")).toHaveText("설치");
    await expect(editorBody(page).locator("ul > li")).toHaveCount(2);
    await expect(editorBody(page).locator(".code-block").getByRole("button", { name: "코드 언어" })).toHaveText("PowerShell");
    await expect(editorBody(page).locator('.callout[data-callout="tip"]')).toContainText("관리자 권한이 필요합니다");
    await expect.poll(() => readText(noteFile(vault, "붙여넣기.html")), { timeout: 6000 }).toContain("<li><strong>WSL</strong> 을 켭니다</li>");
  });

  test("깃허브처럼 '- [ ] '·'- [x] ' 로 치면 할 일 항목이 된다. 글머리 목록 중간에서 치면 그 항목만 바뀐다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '할일');");
    await openNote(page, "할일");
    await editorBody(page).click();
    for (const ch of "- [ ] 첫 할 일") await page.keyboard.type(ch);
    await expect(editorBody(page).locator('ul[data-type="taskList"] li')).toHaveCount(1);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    for (const ch of "- 글머리") await page.keyboard.type(ch);
    await page.keyboard.press("Enter");
    for (const ch of "[x] 끝낸 일") await page.keyboard.type(ch);
    await expect.poll(() => readText(noteFile(vault, "할일.html")), { timeout: 6000 }).toMatch(
      /<li data-checked="false">첫 할 일<\/li>[\s\S]*<li>글머리<\/li>[\s\S]*<li data-checked="true">끝낸 일<\/li>/,
    );
  });

  test("Ctrl+Shift+C 로 고른 곳을 마크다운으로 복사한다. 밑줄 같은 겉모양은 말없이 버린다", async ({ app, page }) => {
    await seed(page, "await v.createNote('', '복사');");
    await openNote(page, "복사");
    await typeAtEnd(page, "굵은 ");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.insertText("글자");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.insertText(" 와 ");
    await page.keyboard.press("ControlOrMeta+u");
    await page.keyboard.insertText("밑줄");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+Shift+c");

    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe("굵은 **글자** 와 밑줄");
    await expect(statusBar(page)).toContainText("마크다운으로 복사했습니다.");
    await expect(statusBar(page)).not.toContainText("밑줄");
  });

  test("하위 목록이 있는 목록과 줄 하나 바꿈을 붙여 넣으면 빈 줄 없이 그대로 들어간다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '목록');");
    await openNote(page, "목록");
    await editorBody(page).click();
    await app.evaluate(({ clipboard }) => clipboard.writeText("- 서버 접속 정보\n    - ID : admin\n    - PW : 1234\n\n첫 줄\n**둘째** 줄"));
    await page.keyboard.press("ControlOrMeta+v");

    await expect(editorBody(page).locator("li li")).toHaveCount(2);
    expect(await editorBody(page).locator("ul > li > p").first().evaluate((p) => p.textContent)).toBe("서버 접속 정보");
    // 저장 파일은 들여 써서 줄을 나눈다. 구조만 본다
    const stored = () => readText(noteFile(vault, "목록.html"));
    await expect.poll(stored, { timeout: 6000 }).toMatch(/<li>서버 접속 정보\s*<ul>\s*<li>ID : admin<\/li>\s*<li>PW : 1234<\/li>\s*<\/ul>\s*<\/li>/);
    expect(await stored()).toContain("<p>첫 줄<br><strong>둘째</strong> 줄</p>");
  });

  test("목록 일부를 들여쓰기째 복사해 붙여도 글머리 목록이 된다", async ({ app, page }) => {
    await seed(page, "await v.createNote('', '들여쓰기');");
    await openNote(page, "들여쓰기");
    await editorBody(page).click();
    await app.evaluate(({ clipboard }) => clipboard.writeText("\t- ID : admin\n\t- PW : 1234"));
    await page.keyboard.press("ControlOrMeta+v");

    await expect(editorBody(page).locator("ul > li")).toHaveText(["ID : admin", "PW : 1234"]);
    await expect(editorBody(page).locator(".code-block")).toHaveCount(0);
  });

  test("VS Code 에서 복사한 코드는 마크다운처럼 보여도 언어가 붙은 코드블록 하나로 들어간다", async ({ page }) => {
    await seed(page, "await v.createNote('', 'VS Code');");
    await openNote(page, "VS Code");
    await editorBody(page).click();
    await editorBody(page).evaluate((target) => {
      const data = new DataTransfer();
      data.setData("text/plain", "@@ -1 +1 @@\n- 1\n+ 2");
      data.setData("vscode-editor-data", JSON.stringify({ mode: "c" }));
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });

    await expect(editorBody(page).locator(".code-block")).toHaveCount(1);
    await expect(editorBody(page).locator(".code-block").getByRole("button", { name: "코드 언어" })).toHaveText("C");
    await expect(editorBody(page).locator("ul")).toHaveCount(0);
  });

  test("VS Code 에서 연 .md 파일의 글은 마크다운 서식으로 들어간다", async ({ page }) => {
    await seed(page, "await v.createNote('', 'README');");
    await openNote(page, "README");
    await editorBody(page).click();
    await editorBody(page).evaluate((target) => {
      const data = new DataTransfer();
      data.setData("text/plain", "## 설치\n\n- 하나\n- 둘");
      data.setData("vscode-editor-data", JSON.stringify({ mode: "markdown" }));
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });

    await expect(editorBody(page).locator("h3")).toHaveText("설치");
    await expect(editorBody(page).locator("ul > li")).toHaveCount(2);
    await expect(editorBody(page).locator(".code-block")).toHaveCount(0);
  });
});
