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

/** 노트를 만들고 h1 다음에 body 를 넣는다. 제목 → 본문 */
function notesWithBodies(notes: Record<string, string>): string {
  return Object.entries(notes)
    .map(([title, body]) => `{ await v.createNote('', ${JSON.stringify(title)}); const f = ${JSON.stringify(`${title}.html`)}; const h = await v.readNote('', f); await v.saveNote('', f, h.replace('</h1>', '</h1>' + ${JSON.stringify(body)})); }`)
    .join(" ");
}

const FILLER = "<p>앞 문단</p>".repeat(60);

test.describe("제목 링크", () => {
  test("제목을 우클릭해 링크 복사하고 노트에 붙이면 제목 글자 링크가 되고, Ctrl+클릭하면 그 제목으로 간다", async ({ page, app, vault }) => {
    await seed(page, notesWithBodies({ 긴노트: `<p>맨 위</p>${FILLER}<h2>설정</h2><p>끝</p>` }));
    await openNote(page, "긴노트");
    const heading = editorBody(page).locator("h2", { hasText: "설정" });
    await heading.scrollIntoViewIfNeeded();
    await heading.click({ button: "right" });
    await page.getByRole("menuitem", { name: "링크 복사" }).click();
    await expect.poll(() => readText(noteFile(vault, "긴노트.html")), { timeout: 6000 }).toMatch(/<h2 data-id="h_[0-9a-f]{12}">설정<\/h2>/);
    const headingId = /<h2 data-id="(h_[0-9a-f]{12})">/.exec(await readText(noteFile(vault, "긴노트.html")))?.[1] ?? "";
    // 노트 밖에 붙이면 "노트 › 제목 (n_…#h_…)" 글자고, 같은 노트에 붙이면 링크 문구에서 노트 이름을 뗀다
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toMatch(new RegExp(`^긴노트 › 설정 \\(n_[0-9a-f]{12}#${headingId}\\)$`));

    await editorBody(page).locator("p", { hasText: "맨 위" }).click();
    await page.keyboard.press("End");
    await page.keyboard.press("ControlOrMeta+v");
    const link = editorBody(page).locator(`a[href$='#${headingId}']`);
    await expect(link).toHaveText("설정");
    await expect(heading).not.toBeInViewport();

    await link.click({ modifiers: ["ControlOrMeta"] });
    await expect(heading).toBeInViewport();
  });

  test("Ctrl+K 에서 다른 노트를 고르면 그 노트의 제목을 고를 수 있고, 그 노트 파일에는 제목 ID 만 붙는다", async ({ page, vault }) => {
    await seed(page, notesWithBodies({ 본문: "<p>참고 </p>", 대상: "<h2>설치</h2><p>설치 내용</p><h3>세부</h3><h2>설정</h2><p>설정 내용</p>" }));
    const before = await readText(noteFile(vault, "대상.html"));
    await openNote(page, "본문");
    await typeAtEnd(page, "");
    await page.keyboard.press("ControlOrMeta+k");
    const input = page.getByRole("textbox", { name: "링크 주소, 파일 경로 또는 노트 제목" });
    await input.fill("대상");
    const list = page.getByRole("listbox", { name: "링크 대상" });
    await expect(list.getByRole("option").first()).toContainText("대상");
    await input.press("Enter");
    await expect(list.getByRole("option")).toHaveText(["노트 맨 위", "설치", "세부", "설정"]);
    await expect(list.getByRole("option", { name: "노트 맨 위" })).toHaveAttribute("aria-selected", "true");
    await input.fill("설정");
    await expect(list.getByRole("option")).toHaveText(["노트 맨 위", "설정"]);
    await input.press("ArrowDown");
    await input.press("Enter");

    const link = editorBody(page).locator("a[href*='#h_']");
    await expect(link).toHaveText("대상 › 설정");
    await expect.poll(() => readText(noteFile(vault, "대상.html")), { timeout: 6000 }).toMatch(/<h2 data-id="h_[0-9a-f]{12}">설정<\/h2>/);
    const after = await readText(noteFile(vault, "대상.html"));
    expect(after.replace(/ data-id="h_[0-9a-f]{12}"/, "")).toBe(before);

    // 마우스를 올리면 그 제목부터 미리 보인다
    await link.hover();
    const preview = page.getByRole("tooltip");
    await expect(preview).toContainText("설정 설정 내용");
    await expect(preview).not.toContainText("설치 내용");
  });

  test("링크로 다른 노트에 갔다가 Alt+← 로 돌아오면 링크를 누른 자리가 보이고, Alt+→ 로 가면 그 제목 자리로 간다", async ({ page }) => {
    await seed(page, notesWithBodies({ 출발: `<p>맨 위</p>${FILLER}<p>여기 링크</p>`, 도착: `<p>도착 맨 위</p>${FILLER}<h2>목표</h2><p>끝</p>` }));
    await openNote(page, "출발");
    await editorBody(page).locator("p", { hasText: "여기 링크" }).click();
    await page.keyboard.press("End");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("textbox", { name: "링크 주소, 파일 경로 또는 노트 제목" }).fill("도착");
    const list = page.getByRole("listbox", { name: "링크 대상" });
    await expect(list.getByRole("option").first()).toContainText("도착");
    await page.keyboard.press("Enter");
    await expect(list.getByRole("option", { name: "목표" })).toBeVisible();
    await list.getByRole("option", { name: "목표" }).click();
    const link = editorBody(page).locator("a[href*='#h_']");
    await expect(link).toHaveText("도착 › 목표");

    await link.click({ modifiers: ["ControlOrMeta"] });
    const target = editorBody(page).locator("h2", { hasText: "목표" });
    await expect(target).toBeInViewport();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.locator(".note-title")).toHaveValue("출발");
    await expect(editorBody(page).locator("a[href*='#h_']")).toBeInViewport();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(page.locator(".note-title")).toHaveValue("도착");
    await expect(target).toBeInViewport();
  });

  test("이 노트의 제목에 링크를 걸고, 그 제목을 문단으로 바꾸면 취소선이 되고 되돌리면 풀린다", async ({ page }) => {
    await seed(page, notesWithBodies({ 본문: "<h2>개요</h2><p>내용</p>" }));
    await openNote(page, "본문");
    await typeAtEnd(page, " ");
    await page.keyboard.press("ControlOrMeta+k");
    const list = page.getByRole("listbox", { name: "링크 대상" });
    await expect(list.getByRole("option").first()).toHaveText("이 노트의 제목");
    await page.keyboard.press("Enter");
    await expect(list.getByRole("option")).toHaveText(["노트 맨 위", "개요"]);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const link = editorBody(page).locator("a[href*='#h_']");
    await expect(link).toHaveText("개요");
    await expect(editorBody(page).locator(".note-link.broken")).toHaveCount(0);

    await editorBody(page).locator("h2").click();
    await page.keyboard.press("ControlOrMeta+Alt+Digit4");
    await expect(editorBody(page).locator("h2")).toHaveCount(0);
    await expect(editorBody(page).locator(".note-link.broken")).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorBody(page).locator("h2")).toHaveCount(1);
    await expect(editorBody(page).locator(".note-link.broken")).toHaveCount(0);
  });
});

test.describe("링크", () => {
  test("링크 끝 글자를 지우고 이어 치면(한글 조합 포함) 링크 문구가 이어지고, 띄어쓰기·Enter 뒤는 링크 밖에 쳐진다", async ({ page, vault }) => {
    await seed(page, notesWithBodies({ 인사: '<p>끝에 <a href="https://example.com" data-button="solid-green">감사합니다</a></p>' }));
    await openNote(page, "인사");
    await editorBody(page).locator("p", { hasText: "끝에" }).click({ position: { x: 2, y: 5 } });
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    // 한글 입력기로 치듯 글자마다 여러 단계로 조합해 넣는다
    const cdp = await page.context().newCDPSession(page);
    for (const [first, done] of [["ㄴ", "니"], ["ㄷ", "다"]] as const) {
      await cdp.send("Input.imeSetComposition", { text: first, selectionStart: 1, selectionEnd: 1 });
      await cdp.send("Input.imeSetComposition", { text: done, selectionStart: 1, selectionEnd: 1 });
      await cdp.send("Input.insertText", { text: done });
    }
    await expect(editorBody(page).locator("a")).toHaveText("감사합니다");

    await page.keyboard.press("Space");
    await page.keyboard.insertText("뒤");
    await page.keyboard.press("Enter");
    await cdp.send("Input.imeSetComposition", { text: "ㄷ", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.imeSetComposition", { text: "다", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.insertText", { text: "다" });
    await expect.poll(() => readText(noteFile(vault, "인사.html")), { timeout: 6000 }).toMatch(
      /<a [^>]*data-button="solid-green"[^>]*>감사합니다<\/a> 뒤<\/p>\s*<p>다<\/p>/,
    );

    // 지우지 않고 링크 끝에 커서를 두고 치면 링크 밖이다
    await editorBody(page).locator("p", { hasText: "끝에" }).click({ position: { x: 2, y: 5 } });
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.insertText("!");
    await expect(editorBody(page).locator("a")).toHaveText("감사합니다");
  });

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
