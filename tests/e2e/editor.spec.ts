import { caretKeys, editorBody, expect, insertNoteLink, noteFile, openNote, readText, seed, statusBar, test, typeAtEnd } from "./app.js";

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

  test("단축키는 보이는 이름을 따른다 — Ctrl+Alt+2 는 제목 2, Ctrl+Alt+4 는 본문", async ({ page }) => {
    await seed(page, "await v.createNote('', '단축키');");
    await openNote(page, "단축키");
    await typeAtEnd(page, "중간 제목");
    await page.keyboard.press("ControlOrMeta+Alt+2");
    await expect(editorBody(page).locator("h3")).toHaveText("중간 제목");
    const styles = page.getByRole("radiogroup", { name: "문단 스타일" });
    await expect(styles.getByRole("radio", { checked: true })).toHaveText("제목 2");
    await page.keyboard.press("ControlOrMeta+Alt+4");
    await expect(editorBody(page).locator("p")).toHaveText("중간 제목");
  });

  test("한글 입력기가 key 를 'Process' 로 보내도 숫자 키 자리로 받는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '입력기');");
    await openNote(page, "입력기");
    await typeAtEnd(page, "제목");
    await editorBody(page).evaluate((element) => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "Process", code: "Digit3", keyCode: 229, ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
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

    await page.keyboard.press("ControlOrMeta+Shift+L");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain("<p>가운데 글</p>");
  });

  test("인라인 코드 버튼은 선택한 글자를 code 로 감싼다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '코드');");
    await openNote(page, "코드");
    await typeAtEnd(page, "wsl");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await page.locator(".editor-toolbar").getByRole("button", { name: "인라인 코드" }).click();
    await expect(editorBody(page).locator("code")).toHaveText("wsl");
    await expect.poll(() => readText(noteFile(vault, "코드.html")), { timeout: 6000 }).toContain("<p><code>wsl</code></p>");
  });

  test("인라인 코드 끝에서 이어 치면 코드가 이어지고, → 를 누르면 커서는 그대로 서식에서만 빠진다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '코드끝');");
    await openNote(page, "코드끝");
    await typeAtEnd(page, "wsl");
    await page.keyboard.press(caretKeys.selectToLineStart);
    const codeButton = page.locator(".editor-toolbar").getByRole("button", { name: "인라인 코드" });
    await codeButton.click();
    await page.keyboard.press(caretKeys.documentEnd);
    await page.keyboard.type("x");
    await expect(editorBody(page).locator("code")).toHaveText("wslx");

    // 줄 끝: → 로 빠지면 공백 없이 일반 글이 이어진다
    await page.keyboard.press("ArrowRight");
    await expect(codeButton).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.type(" 명령");
    await expect(editorBody(page).locator("code")).toHaveText("wslx");

    // 문장 가운데: 코드 바로 뒤에서 → 는 커서를 옮기지 않고 서식에서만 빠진다
    for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("y");
    await expect(editorBody(page).locator("code")).toHaveText("wslx");
    await expect.poll(() => readText(noteFile(vault, "코드끝.html")), { timeout: 6000 }).toContain("<p><code>wslx</code>y 명령</p>");
  });

  test("Ctrl+Shift+V 는 서식 없이 붙여넣는다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '붙여넣기');");
    await openNote(page, "붙여넣기");
    await editorBody(page).click();
    await app.evaluate(({ clipboard, ClipboardItem }) =>
      clipboard.write([new ClipboardItem({ "text/html": "<p><strong>굵은</strong> 글</p>", "text/plain": "굵은 글" })]),
    );

    if (process.platform === "darwin") {
      // macOS 는 메뉴의 Cmd+Shift+V 가 서식 없이 붙여넣는다. Playwright 는 이 키를 메뉴 명령으로 보내지 못해 메뉴가 부르는 명령을 직접 부른다
      const accelerator = await app.evaluate(({ Menu }) =>
        Menu.getApplicationMenu()
          ?.items.flatMap((item) => item.submenu?.items ?? [])
          .find((item) => item.role?.toLowerCase() === "pasteandmatchstyle")?.accelerator,
      );
      expect(accelerator).toBe("Cmd+Shift+V");
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.pasteAndMatchStyle());
    } else {
      await page.keyboard.press("Control+Shift+V");
    }
    await expect(editorBody(page)).toHaveText("굵은 글");
    await expect(editorBody(page).locator("strong")).toHaveCount(0);

    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+V");
    await expect(editorBody(page).locator("strong")).toHaveText("굵은");
    await expect.poll(() => readText(noteFile(vault, "붙여넣기.html")), { timeout: 6000 }).toContain("<p>굵은 글</p>");
  });
});

test.describe("색 고르기", () => {
  test("글자색과 형광은 기본(없음) + 같은 계열 11색이 같은 자리에 놓인다(노션처럼 짝)", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '색');");
    await openNote(page, "색");
    await editorBody(page).click();
    await page.keyboard.insertText("초록 글");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await page.locator(".editor-toolbar").getByRole("button", { name: "형광" }).click();
    await expect(page.getByRole("button", { name: "형광 없음" })).toHaveText("");
    const marks = page.locator(".color-grid .swatch-button");
    await expect(marks).toHaveCount(12);
    await page.getByRole("button", { name: "형광 청록" }).click();
    await page.locator(".editor-toolbar").getByRole("button", { name: "글자색" }).click();
    await expect(page.getByRole("button", { name: "기본색" })).toHaveText("A");
    await expect(page.locator(".color-grid .swatch-button")).toHaveCount(12);
    await page.getByRole("button", { name: "초록", exact: true }).click();
    await expect.poll(() => readText(noteFile(vault, "색.html")), { timeout: 6000 }).toContain('<span style="color: #37b24d"><mark data-color="teal">초록 글</mark></span>');
  });
});

test.describe("끌어서 고르기", () => {
  test("글 왼쪽 밖·트리까지 끌어도 줄 첫 글자부터, 오른쪽 밖은 줄 끝까지 고른다", async ({ page }) => {
    await seed(page, "await v.createNote('', '고르기');");
    await openNote(page, "고르기");
    await typeAtEnd(page, "첫째 줄 문장");
    await page.keyboard.press("Enter");
    await page.keyboard.type("둘째 줄 가나다라마바사아자차");
    const line = (await editorBody(page).locator("p").nth(1).boundingBox())!;
    const y = line.y + line.height / 2;
    const selected = () => page.evaluate(() => getSelection()?.toString() ?? "");
    // 고른 글자 위에서 누르면 글자를 끌어 옮기기 시작하므로, 매번 키로 선택을 푼다
    const collapse = async () => {
      await page.keyboard.press("End");
      await page.waitForTimeout(600);
    };
    for (const endX of [line.x - 3, line.x - 66, line.x - 160, 5]) {
      await collapse();
      await page.mouse.move(line.x + 120, y);
      await page.mouse.down();
      await page.mouse.move(endX, y, { steps: 12 });
      await page.mouse.up();
      await expect.poll(selected).toMatch(/^둘째 줄 /);
    }
    await collapse();
    await page.mouse.move(line.x + 30, y);
    await page.mouse.down();
    await page.mouse.move(line.x + line.width + 200, y, { steps: 12 });
    await page.mouse.up();
    await expect.poll(selected).toMatch(/아자차$/);
  });
});

test.describe("위첨자·아래첨자", () => {
  test("단추와 단축키로 걸고, 저장 파일에 sup·sub 로 남는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '첨자');");
    await openNote(page, "첨자");
    await typeAtEnd(page, "H2O");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    const sub = page.getByRole("button", { name: "아래첨자" });
    await sub.click();
    await expect(editorBody(page).locator("sub")).toHaveText("2");
    await expect(sub).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("End");
    await page.keyboard.insertText(" 2");
    await page.keyboard.press("ControlOrMeta+Shift+Period");
    await page.keyboard.insertText("10");
    await page.keyboard.press("ControlOrMeta+Shift+Period");
    await page.keyboard.insertText(" 끝");
    await expect(editorBody(page).locator("sup")).toHaveText("10");
    await expect(page.getByRole("button", { name: "각주" })).toBeVisible();
    await page.locator(".editor-toolbar").screenshot({ path: process.env["DEVNOTE_SHOT_DIR"] === undefined ? "test-results/script-toolbar.png" : `${process.env["DEVNOTE_SHOT_DIR"]}/script-toolbar.png` });
    await expect.poll(() => readText(noteFile(vault, "첨자.html")), { timeout: 6000 }).toContain("<p>H<sub>2</sub>O 2<sup>10</sup> 끝</p>");
  });
});

test.describe("툴바", () => {
  test("좁은 창에서 툴바가 두 줄이 되면 본문이 길어도 둘째 줄이 본문을 덮지 않는다", async ({ page }) => {
    await seed(
      page,
      "const r = await v.createNote('', '긴 노트'); if (!r.result.ok) throw new Error('만들지 못함'); const n = r.result.note; const html = await v.readNote(n.categoryPath, n.fileName); await v.saveNote(n.categoryPath, n.fileName, html.replace('</article>', '<p>줄</p>'.repeat(80) + '</article>'));",
    );
    await openNote(page, "긴 노트");
    const toolbar = page.locator(".editor-toolbar");
    const insert = toolbar.getByRole("button", { name: /삽입/ });
    const [bar, button, scroll] = await Promise.all([toolbar.boundingBox(), insert.boundingBox(), page.locator(".editor-scroll").boundingBox()]);
    if (bar === null || button === null || scroll === null) throw new Error("툴바나 본문이 없다");
    // 시험 창(1024)에서 툴바는 두 줄이다
    expect(bar.height).toBeGreaterThan(60);
    expect(button.y + button.height).toBeLessThanOrEqual(scroll.y);
  });
});

test.describe("목록", () => {
  test("빈 상위 항목 끝에서 Delete 를 누르면 하위 항목 글이 올라오고, 그 하위 항목은 한 단계씩 따라 올라온다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '목록잇기');");
    await openNote(page, "목록잇기");
    await editorBody(page).click();
    await page.keyboard.type("- x");
    for (const [key, text] of [["Tab", "B"], ["Tab", "C"], ["Shift+Tab", "D"], ["Shift+Tab", "E"]] as const) {
      await page.keyboard.press("Enter");
      await page.keyboard.press(key);
      await page.keyboard.type(text);
    }
    await page.keyboard.press(caretKeys.documentStart);
    await page.keyboard.press("Delete");
    await page.keyboard.press("Delete");
    await expect.poll(() => readText(noteFile(vault, "목록잇기.html")), { timeout: 6000 }).toContain(
      "<ul>\n    <li>B\n      <ul>\n        <li>C</li>\n        <li>D</li>\n      </ul>\n    </li>\n    <li>E</li>\n  </ul>",
    );
    // 이은 자리에서 이어 친다
    await page.keyboard.type("앞");
    await expect(editorBody(page).locator("li").first().locator("p").first()).toHaveText("앞B");
  });

  test("번호 매기기: 앞 목록에 이어 매기고, 시작 번호를 정하고, 우클릭 메뉴로도 연다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '번호');");
    await openNote(page, "번호");
    const numbering = page.getByRole("button", { name: "번호 매기기" });
    await editorBody(page).click();
    await page.keyboard.type("설명");
    // 번호 목록 밖에서는 쓸 수 없다
    await expect(numbering).toBeDisabled();
    await page.keyboard.press("Enter");
    await page.keyboard.type("1. 하나");
    await page.keyboard.press("Enter");
    await page.keyboard.type("둘");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("사이 글");
    await page.keyboard.press("Enter");
    await page.keyboard.type("1. 셋");

    await numbering.click();
    // 선택판은 번호 목록 단추 왼쪽 끝 아래에서 열린다
    const panelBox = await page.locator(".numbering-panel").boundingBox();
    const listButtonBox = await page.getByRole("button", { name: "번호 목록" }).boundingBox();
    expect(Math.abs((panelBox?.x ?? 0) - (listButtonBox?.x ?? 0))).toBeLessThan(8);
    const continueButton = page.getByRole("button", { name: /이어 매기기/ });
    await expect(continueButton).toContainText("3부터");
    await continueButton.click();
    await expect.poll(() => readText(noteFile(vault, "번호.html")), { timeout: 6000 }).toContain('<ol start="3">\n    <li>셋</li>');
    // 고른 뒤 바로 이어 친다
    await page.keyboard.type("째");
    await expect(editorBody(page).locator("ol").last()).toHaveText("셋째");

    await numbering.click();
    const start = page.getByRole("spinbutton", { name: "시작 번호" });
    await expect(start).toBeFocused();
    await expect(start).toHaveValue("3");
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");
    await expect(start).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "번호.html")), { timeout: 6000 }).toContain('<ol start="10">');

    // 첫 목록에는 이어 맬 앞 목록이 없다
    await editorBody(page).locator("ol").first().getByText("하나").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "앞 목록에 이어 번호 매기기" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "시작 번호 설정…" }).click();
    await expect(start).toBeFocused();
    await expect(start).toHaveValue("1");
    await page.keyboard.type("5");
    await page.getByRole("button", { name: "적용" }).click();
    await expect.poll(() => readText(noteFile(vault, "번호.html")), { timeout: 6000 }).toContain('<ol start="5">\n    <li>하나</li>');
    // 목록 밖 우클릭은 메뉴를 띄우지 않는다
    await editorBody(page).getByText("사이 글").click({ button: "right" });
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("줄 맨 앞에 4. 를 치면 4부터 시작하는 번호 목록이 된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '넷부터');");
    await openNote(page, "넷부터");
    await editorBody(page).click();
    await page.keyboard.type("4. 넷");
    await page.keyboard.press("Enter");
    await page.keyboard.type("다섯");
    await expect.poll(() => readText(noteFile(vault, "넷부터.html")), { timeout: 6000 }).toContain('<ol start="4">\n    <li>넷</li>\n    <li>다섯</li>');
  });
});

test.describe("긴 제목", () => {
  test("제목이 길면 아래 줄로 이어져 다 보이고, 붙여 넣은 줄바꿈은 공백이 된다", async ({ page }) => {
    await seed(page, "await v.createNote('', '짧은 제목');");
    await openNote(page, "짧은 제목");
    const title = page.locator(".note-title");
    const oneLine = await title.evaluate((element) => element.clientHeight);
    const long = "아주 긴 노트 제목이 본문 폭을 넘으면 ".repeat(5).trim();
    await title.fill(long.replace("노트 제목", "노트\n제목"));
    await expect(title).toHaveValue(long);
    await expect.poll(() => title.evaluate((element) => element.clientHeight)).toBeGreaterThan(oneLine * 1.5);
    expect(await title.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    await title.press("Enter");
    await expect(editorBody(page)).toBeFocused();
    await expect(title).toHaveValue(long);
  });
});

test.describe("내 기호", () => {
  test("눌러 넣고, 붙여 더하고, 편집에서만 끌어 순서를 바꾸고 지운다. 다시 열어도 남는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '기호');");
    await openNote(page, "기호");
    await typeAtEnd(page, "범위 ");
    const open = page.getByRole("button", { name: "기호", exact: true });
    const panel = page.getByRole("dialog", { name: "내 기호" });
    const cells = panel.locator(".symbol-insert");

    await open.click();
    await panel.getByRole("button", { name: "± 넣기" }).click();
    await expect(panel).toBeHidden();
    await page.keyboard.type("5");
    await expect(editorBody(page).locator("p").first()).toHaveText("범위 ±5");

    await open.click();
    const input = panel.getByRole("textbox");
    await expect(input).toBeFocused();
    await input.fill("π kΩ →");
    await input.press("Enter");
    await expect(cells).toHaveCount(25);
    expect((await cells.allTextContents()).slice(-2)).toEqual(["π", "kΩ"]);

    const from = (await panel.getByRole("button", { name: "π 넣기" }).boundingBox())!;
    const to = (await cells.first().boundingBox())!;
    const dragToFront = async (): Promise<void> => {
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + 4, to.y + to.height / 2, { steps: 5 });
      await page.mouse.up();
    };
    await dragToFront();
    await expect(cells.first()).toHaveText("→");
    await expect(panel).toBeVisible();

    await panel.getByRole("button", { name: "편집" }).click();
    await dragToFront();
    await expect(cells.first()).toHaveText("π");
    if (process.env["SHOTS"] !== undefined) await panel.screenshot({ path: `${process.env["SHOTS"]}/symbols-edit.png` });
    await panel.getByRole("button", { name: "Δ 지우기" }).click();
    await panel.getByRole("button", { name: "완료" }).click();
    await expect(cells).toHaveCount(24);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();

    await page.reload();
    await openNote(page, "기호");
    await open.click();
    await expect(cells.first()).toHaveText("π");
    await expect(panel.getByRole("button", { name: "Δ 넣기" })).toHaveCount(0);
  });
});

test.describe("코드블록 줄 번호", () => {
  test("우클릭해 그 블록만 켜고 끈다. 저장되고, 코드 글자에는 번호가 섞이지 않는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '줄 번호');");
    const file = noteFile(vault, "줄-번호.html");
    await openNote(page, "줄 번호");
    await editorBody(page).click();
    await page.keyboard.type("```c ");
    await page.keyboard.type("int a;");
    await page.keyboard.press("Enter");
    await page.keyboard.type("int b;");
    const block = editorBody(page).locator(".code-block");
    const numbers = block.locator(".code-line-numbers");
    await expect(numbers).toHaveCount(0);

    await block.locator("pre").click({ button: "right" });
    await page.getByRole("menuitem", { name: "줄 번호 표시" }).click();
    await expect(numbers).toHaveText("1\n2");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain('<pre data-line-numbers=""><code data-lang="c">int a;\nint b;</code></pre>');

    await block.locator("pre code").click();
    await page.keyboard.press("ControlOrMeta+End");
    await block.locator("pre").click({ button: "right" });
    await page.getByRole("menuitem", { name: "줄 번호 숨기기" }).click();
    await expect(numbers).toHaveCount(0);
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain('<pre><code data-lang="c">');
  });
});

test.describe("버튼 모양 링크", () => {
  test("우클릭으로 버튼이 되고 모양과 색을 바로 고른다. 그냥 눌러 노트가 열리고, 링크 창에서 글자로 되돌린다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '대상'); await v.createNote('', '버튼');");
    const file = noteFile(vault, "버튼.html");
    await openNote(page, "버튼");
    await editorBody(page).click();
    await insertNoteLink(page, "대상", "대상");
    const link = editorBody(page).locator("a[href]");

    await link.click({ button: "right" });
    await page.getByRole("menuitem", { name: "버튼으로 표시" }).click();
    await expect(link).toHaveAttribute("data-button", "");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain('<a data-button="" href="note://');

    // 버튼으로 바꾸면 모양 고르기가 바로 열리고, 골라도 닫히지 않는다
    await page.getByRole("radio", { name: "진하게" }).click();
    await page.getByRole("radio", { name: "초록" }).click();
    await expect(link).toHaveAttribute("data-button", "solid-green");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await link.click({ button: "right" });
    await expect(page.getByRole("radio", { name: "초록" })).toBeChecked();
    await link.hover();
    await page.waitForTimeout(700);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page.getByRole("radio", { name: "빨강" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain('<a data-button="solid-red" href="note://');

    await link.click();
    await expect(page.locator(".note-title")).toHaveValue("대상");

    await openNote(page, "버튼");
    await link.click({ button: "right" });
    await page.getByRole("menuitem", { name: "링크 편집" }).click();
    const asButton = page.getByRole("dialog", { name: "링크" }).getByRole("checkbox", { name: "버튼으로 표시" });
    await expect(asButton).toBeChecked();
    await asButton.uncheck();
    await expect(link).not.toHaveAttribute("data-button");
  });
});

test.describe("글 서식 막대", () => {
  test("글을 끌어 고르고 손을 떼면 고른 곳 위에 막대가 뜨고 굵게·형광을 적용하며, 커서만 있거나 코드블록 안이면 뜨지 않는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '서식막대');");
    await openNote(page, "서식막대");
    await typeAtEnd(page, "자주 쓰는 서식");
    const bar = page.getByRole("toolbar", { name: "글 서식" });
    await expect(bar).toHaveCount(0);

    const words = await editorBody(page).locator("p", { hasText: "자주 쓰는 서식" }).evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, y: rect.top + rect.height / 2 };
    });
    await page.mouse.move(words.left + 1, words.y);
    await page.mouse.down();
    await page.mouse.move(words.right - 1, words.y, { steps: 8 });
    await expect(bar).toHaveCount(0);
    await page.mouse.up();
    await expect(bar).toBeVisible();
    const barBox = (await bar.boundingBox())!;
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(words.top);

    await bar.getByRole("button", { name: "굵게" }).click();
    await expect(bar.getByRole("button", { name: "굵게" })).toHaveAttribute("aria-pressed", "true");
    await bar.getByRole("button", { name: "형광" }).click();
    await page.getByRole("button", { name: "형광 노랑" }).click();
    await expect.poll(() => readText(noteFile(vault, "서식막대.html")), { timeout: 6000 }).toContain('<strong><mark data-color="yellow">자주 쓰는 서식</mark></strong>');

    await page.keyboard.press(caretKeys.documentEnd);
    await expect(bar).toHaveCount(0);

    await page.keyboard.press("Enter");
    await page.keyboard.type("```");
    await page.keyboard.press("Enter");
    await page.keyboard.type("int x;");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await expect(bar).toHaveCount(0);
  });
});
