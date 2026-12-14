import { caretKeys, editorBody, expect, insertNoteLink, noteFile, openNote, readText, seed, test, treeRow, typeAtEnd } from "./app.js";

const TWO_NOTES = "await v.createNote('', '본문'); await v.createNote('', 'Docker 설치');";

test.describe("노트 링크", () => {
  test("[[ 로 노트를 찾아 고르면 제목 글자에 note:// 링크가 걸린다", async ({ page, vault }) => {
    await seed(page, TWO_NOTES);
    await openNote(page, "본문");
    await typeAtEnd(page, "먼저 ");
    await page.keyboard.type("[[Dock");

    const menu = page.getByRole("listbox", { name: "노트 링크" });
    await expect(menu.getByRole("option")).toHaveCount(1);
    await expect(menu.getByRole("option")).toContainText("Docker 설치");
    await page.keyboard.press("Enter");
    await page.keyboard.type(" 를 끝냅니다");

    const link = editorBody(page).locator("a[href^='note://']");
    await expect(link).toHaveText("Docker 설치");
    await expect.poll(() => readText(noteFile(vault, "본문.html")), { timeout: 6000 }).toMatch(
      /<p>먼저 <a href="note:\/\/n_[0-9a-f]{12}">Docker 설치<\/a> 를 끝냅니다<\/p>/,
    );
  });

  test("/ 메뉴의 노트 링크도 같은 검색을 연다", async ({ page }) => {
    await seed(page, TWO_NOTES);
    await openNote(page, "본문");
    await editorBody(page).click();
    await page.keyboard.type("/노트");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox", { name: "노트 링크" })).toBeVisible();
  });

  test("Ctrl+클릭으로 그 노트를 열고, 마우스를 올리면 앞부분을 미리 보여 준다", async ({ page }) => {
    await seed(page, TWO_NOTES);
    await openNote(page, "Docker 설치");
    await typeAtEnd(page, "WSL 2 엔진을 켭니다.");
    await openNote(page, "본문");
    await editorBody(page).click();
    await insertNoteLink(page, "Docker", "Docker 설치");

    const link = editorBody(page).locator("a[href^='note://']");
    await link.hover();
    const preview = page.getByRole("tooltip");
    await expect(preview).toContainText("Docker 설치");
    await expect(preview).toContainText("WSL 2 엔진을 켭니다.");

    await link.click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".note-title")).toHaveValue("Docker 설치");
    // 트리도 연 노트를 골라 둔다
    await expect(treeRow(page, "Docker 설치")).toHaveClass(/selected/);
    await expect(treeRow(page, "본문")).not.toHaveClass(/selected/);
  });

  for (const edge of ["top", "bottom"] as const) {
    test(`링크 글자보다 높은 줄의 ${edge === "top" ? "위" : "아래"} 끝을 Ctrl+클릭해도 그 노트를 연다`, async ({ page }) => {
      await seed(page, TWO_NOTES);
      await openNote(page, "본문");
      await editorBody(page).click();
      await page.keyboard.insertText("앞 글 ");
      await insertNoteLink(page, "Docker", "Docker 설치");
      await page.keyboard.insertText(" 뒤 글");
      const link = editorBody(page).locator("a[href^='note://']");
      const box = await link.boundingBox();
      const line = await link.evaluate((anchor) => {
        const rect = anchor.closest("p")?.getBoundingClientRect();
        return rect === undefined ? null : { top: rect.top, bottom: rect.bottom };
      });
      if (box === null || line === null) throw new Error("링크가 없다");
      await page.keyboard.down("ControlOrMeta");
      await page.mouse.click(box.x + box.width / 2, edge === "top" ? line.top + 1.5 : line.bottom - 1.5);
      await page.keyboard.up("ControlOrMeta");
      await expect(page.locator(".note-title")).toHaveValue("Docker 설치");
    });
  }

  test("가리키는 노트를 지우면 취소선이 된다", async ({ page }) => {
    await seed(page, TWO_NOTES);
    await openNote(page, "본문");
    await editorBody(page).click();
    await insertNoteLink(page, "Docker", "Docker 설치");
    await expect(editorBody(page).locator(".note-link")).toHaveCount(1);

    await treeRow(page, "Docker 설치").click({ button: "right" });
    await page.getByRole("menuitem", { name: /휴지통/ }).click();
    await expect(editorBody(page).locator(".note-link.broken")).toHaveCount(1);
  });

  test("트리에서 노트를 끌어 본문에 놓으면 노트 링크가 된다", async ({ page }) => {
    await seed(page, TWO_NOTES);
    await openNote(page, "본문");
    await typeAtEnd(page, "참고: ");
    const source = await treeRow(page, "Docker 설치").boundingBox();
    const target = await editorBody(page).locator("p").first().boundingBox();
    if (source === null || target === null) throw new Error("끌 자리를 찾지 못했다");
    await page.mouse.move(source.x + 40, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(source.x + 60, source.y + source.height / 2 + 10, { steps: 4 });
    await page.mouse.move(target.x + target.width - 4, target.y + target.height / 2, { steps: 16 });
    await page.mouse.up();
    await expect(editorBody(page).locator("a[href^='note://']")).toHaveText("Docker 설치");
    await expect(editorBody(page).locator("p").first()).toHaveText("참고: Docker 설치");
  });
});

test.describe("링크", () => {
  test("글을 고르고 Ctrl+K 에 주소를 넣으면 그 글에 링크가 걸린다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '바깥');");
    await openNote(page, "바깥");
    await typeAtEnd(page, "공식 문서");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByRole("textbox", { name: "링크 주소, 파일 경로 또는 노트 제목" });
    await input.fill("learn.microsoft.com/wsl");
    await expect(page.getByRole("listbox", { name: "링크 대상" })).toContainText("https://learn.microsoft.com/wsl");
    await input.press("Enter");
    await expect.poll(() => readText(noteFile(vault, "바깥.html")), { timeout: 6000 }).toContain(
      '<p><a href="https://learn.microsoft.com/wsl">공식 문서</a></p>',
    );

    await editorBody(page).locator("a").click();
    await page.getByRole("button", { name: "링크" }).click();
    await page.getByRole("dialog", { name: "링크" }).getByRole("button", { name: "링크 해제" }).click();
    await expect(editorBody(page).locator("a")).toHaveCount(0);
  });

  test("글을 고르고 주소를 붙여 넣으면 링크가 걸린다", async ({ app, page }) => {
    await seed(page, "await v.createNote('', '붙여넣기');");
    await openNote(page, "붙여넣기");
    await typeAtEnd(page, "저장소");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await app.evaluate(({ clipboard }) => clipboard.writeText("https://github.com/x/y"));
    await page.keyboard.press("ControlOrMeta+v");
    await expect(editorBody(page).locator("a[href='https://github.com/x/y']")).toHaveText("저장소");
  });
});
