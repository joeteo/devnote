import { caretKeys, editorBody, expect, insertNoteLink, noteFile, openNote, readText, seed, test, typeAtEnd } from "./app.js";

test.describe("블록 삽입", () => {
  test("/ 를 치면 메뉴가 뜨고, 이어 친 글자로 걸러 Enter 로 넣는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '슬래시');");
    await openNote(page, "슬래시");
    await typeAtEnd(page, "위");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");

    const menu = page.getByRole("listbox", { name: "삽입" });
    await expect(menu).toBeVisible();
    // 페이지 나누기는 페이지 구분 표시를 켠 노트에만 있다
    await expect(menu.getByRole("option")).toHaveCount(12);
    // 자주 쓰는 것부터. 이미지는 거의 Ctrl+V 로 넣으므로 맨 뒤
    await expect(menu.getByRole("option").first()).toContainText("코드블록");
    await expect(menu.getByRole("option").last()).toContainText("이미지");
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
    await expect(page.getByRole("listbox", { name: "삽입" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox", { name: "삽입" })).toHaveCount(0);
    await expect(editorBody(page)).toHaveText("/인");
  });

  test("툴바 + 삽입은 버튼 아래에 메뉴를 열고 본문은 고를 때까지 그대로다. 고르면 글이 있는 줄 아래에 넣는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '삽입');");
    await openNote(page, "삽입");
    await typeAtEnd(page, "앞 문단");
    const button = page.getByRole("button", { name: "삽입" });
    await button.click();

    const menu = page.getByRole("menu", { name: "삽입" });
    await expect(menu).toBeVisible();
    const buttonBox = await button.boundingBox();
    const menuBox = await menu.boundingBox();
    if (buttonBox === null || menuBox === null) throw new Error("메뉴 위치를 읽지 못했다");
    expect(menuBox.y).toBeGreaterThanOrEqual(buttonBox.y + buttonBox.height - 1);
    expect(menuBox.y).toBeLessThan(buttonBox.y + buttonBox.height + 24);
    await expect(editorBody(page)).not.toContainText("/");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(editorBody(page).locator("p")).toHaveCount(1);

    await button.click();
    await menu.getByRole("menuitem", { name: /인용/ }).click();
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
    // 구분선은 Enter 를 쳐야 바뀌고, 커서는 메뉴로 넣을 때처럼 바로 아랫줄에 간다
    await expect(editorBody(page).locator("hr")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await page.keyboard.type("뒤");

    await expect(editorBody(page).locator("h2")).toHaveText("큰 제목");
    await expect(editorBody(page).locator("h3")).toHaveText("중간 제목");
    await expect(editorBody(page).locator("blockquote")).toHaveText("인용문");
    await expect(editorBody(page).locator("hr")).toHaveCount(1);
    await expect(editorBody(page).locator("hr + p")).toHaveText("뒤");
  });
});

test.describe("코드블록", () => {
  test("```c 로 만들고, 색이 입혀지고, data-lang 으로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '코드');");
    await openNote(page, "코드");
    await editorBody(page).click();
    await page.keyboard.type("```c ");
    await page.keyboard.type("int main(void)");
    await page.keyboard.press("Enter");
    await page.keyboard.type("return 0;");

    const block = editorBody(page).locator(".code-block");
    await expect(block.getByRole("button", { name: "코드 언어" })).toHaveText("C");
    await expect(block.locator("code span[style*='color']").first()).toBeVisible();
    await expect.poll(() => readText(noteFile(vault, "코드.html")), { timeout: 6000 }).toContain(
      '<pre><code data-lang="c">int main(void)\nreturn 0;</code></pre>',
    );
  });

  test("언어를 바꾸고 복사 버튼으로 코드를 복사한다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '언어');");
    await openNote(page, "언어");
    await editorBody(page).click();
    await page.keyboard.type("/코드");
    await page.keyboard.press("Enter");
    await page.keyboard.type("print('hi')");

    const block = editorBody(page).locator(".code-block");
    await block.getByRole("button", { name: "코드 언어" }).click();
    await page.getByRole("option", { name: "Python" }).click();
    await expect(block.getByRole("button", { name: "코드 언어" })).toHaveText("Python");
    await expect.poll(() => readText(noteFile(vault, "언어.html")), { timeout: 6000 }).toContain('data-lang="python"');

    await block.hover();
    await block.getByRole("button", { name: "코드 복사" }).click();
    await expect(block.getByRole("button", { name: "코드 복사" })).toHaveText("복사됨");
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe("print('hi')");
  });

  test("코드블록 안에서 Tab 은 4칸 들여쓴다", async ({ page }) => {
    await seed(page, "await v.createNote('', '탭');");
    await openNote(page, "탭");
    await editorBody(page).click();
    await page.keyboard.type("``` ");
    await page.keyboard.press("Tab");
    await page.keyboard.type("x");
    await expect(editorBody(page).locator(".code-block code")).toHaveText("    x");
  });
});

test.describe("콜아웃", () => {
  test("/ 메뉴로 넣고, 아이콘으로 종류를 바꾸고, data-callout 으로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '콜아웃');");
    await openNote(page, "콜아웃");
    await editorBody(page).click();
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.type("재부팅이 필요합니다");

    const callout = editorBody(page).locator(".callout");
    await expect(callout).toHaveAttribute("data-callout", "info");
    await expect.poll(() => readText(noteFile(vault, "콜아웃.html")), { timeout: 6000 }).toContain(
      '<div data-callout="info">\n    <p>재부팅이 필요합니다</p>\n  </div>',
    );

    await callout.getByRole("button", { name: "콜아웃 종류" }).click();
    await page.getByRole("option", { name: "경고" }).click();
    await expect(callout).toHaveAttribute("data-callout", "danger");
    await expect.poll(() => readText(noteFile(vault, "콜아웃.html")), { timeout: 6000 }).toContain('data-callout="danger"');
  });

  test("콜아웃 안에서 Ctrl+Alt+L 로 종류 목록을 열고 화살표·Enter 로 바꾸면 바로 이어 쓴다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '종류');");
    await openNote(page, "종류");
    await editorBody(page).click();
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.type("핵심");
    await page.keyboard.press("ControlOrMeta+Alt+l");
    const list = page.getByRole("listbox", { name: "콜아웃 종류" });
    await expect(list.getByRole("option", { name: "정보" })).toBeFocused();
    await expect(list.getByRole("option")).toHaveText(["정보", "요약", "팁", "중요", "주의", "경고"]);
    for (let step = 0; step < 3; step += 1) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.keyboard.type(" 내용");
    const callout = editorBody(page).locator(".callout");
    await expect(callout).toHaveAttribute("data-callout", "important");
    await expect(callout).toContainText("핵심 내용");
    await expect.poll(() => readText(noteFile(vault, "종류.html")), { timeout: 6000 }).toContain('data-callout="important"');
  });

  test("마지막 빈 줄에서 Enter 로 빠져나가고, 첫 줄 맨 앞 Backspace 는 풀지 않고 콜아웃을 고른다", async ({ page }) => {
    await seed(page, "await v.createNote('', '고르기');");
    await openNote(page, "고르기");
    await editorBody(page).click();
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.type("첫 줄");
    await page.keyboard.press("Enter");
    await page.keyboard.type("둘째 줄");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("밖");

    const callout = editorBody(page).locator(".callout");
    await expect(callout.locator("p")).toHaveCount(2);
    await expect(editorBody(page).locator(":scope > p")).toHaveText("밖");

    await callout.locator("p").first().click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Backspace");
    await expect(editorBody(page).locator(".node-callout")).toHaveClass(/ProseMirror-selectednode/);
    await expect(callout.locator("p")).toHaveCount(2);
    await page.keyboard.press("Backspace");
    await expect(editorBody(page).locator(".callout")).toHaveCount(0);
    await expect(editorBody(page).locator(":scope > p")).toHaveText(["밖"]);
  });

  test("콜아웃 바로 아래 줄 맨 앞 Backspace, 바로 윗줄 끝 Delete 로 콜아웃을 지운다", async ({ page }) => {
    await seed(page, "await v.createNote('', '앞뒤');");
    await openNote(page, "앞뒤");
    await editorBody(page).click();
    await page.keyboard.type("위");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.type("상자");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("아래");
    const callout = editorBody(page).locator(".callout");

    // 아래 줄 맨 앞 Backspace: 글이 상자로 빨려 들어가지 않고 상자가 골라진다
    await page.keyboard.press("Home");
    await page.keyboard.press("Backspace");
    await expect(editorBody(page).locator(".node-callout")).toHaveClass(/ProseMirror-selectednode/);
    await expect(editorBody(page).locator(":scope > p")).toHaveText(["위", "아래"]);
    await page.keyboard.press("Escape");

    // 윗줄 끝 Delete
    await editorBody(page).locator(":scope > p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Delete");
    await expect(editorBody(page).locator(".node-callout")).toHaveClass(/ProseMirror-selectednode/);
    await page.keyboard.press("Delete");
    await expect(editorBody(page).locator(".callout")).toHaveCount(0);
    await expect(editorBody(page).locator(":scope > p")).toHaveText(["위", "아래"]);
  });

  test("글 끝이 콜아웃이어도 그 아래를 눌러 이어 쓴다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '끝 상자');");
    await openNote(page, "끝 상자");
    await editorBody(page).click();
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.type("상자 안");
    const callout = editorBody(page).locator(".callout");
    const box = await callout.boundingBox();
    if (box === null) throw new Error("콜아웃이 없다");
    await page.mouse.click(box.x + 40, box.y + box.height + 20);
    await page.keyboard.insertText("이어 쓴 글");
    await expect(callout).toHaveText(/상자 안/);
    await expect(callout).not.toContainText("이어 쓴 글");
    await expect.poll(() => readText(noteFile(vault, "끝-상자.html")), { timeout: 6000 }).toMatch(/<\/div>\s*<p>이어 쓴 글<\/p>/);
  });

  test("콜아웃을 걸쳐 고른 범위를 지우면 콜아웃도 함께 지워진다", async ({ page }) => {
    await seed(page, "await v.createNote('', '걸쳐');");
    await openNote(page, "걸쳐");
    await editorBody(page).click();
    await page.keyboard.type("앞 글");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.type("상자");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("뒤 글");
    await editorBody(page).locator(":scope > p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press(caretKeys.selectToDocumentEnd);
    await page.keyboard.press("Backspace");
    await expect(editorBody(page).locator(".callout")).toHaveCount(0);
    await expect(editorBody(page).locator(":scope > p").first()).toHaveText("앞 글");
  });
});

test.describe("표", () => {
  test("/ 메뉴로 3×3 표를 넣고, Tab 으로 칸을 옮기며 쓰면 thead 로 저장되고 머리글 칸은 가운데 정렬이다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '표');");
    await openNote(page, "표");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");
    await page.keyboard.type("이름");
    await page.keyboard.press("Tab");
    await page.keyboard.type("값");

    const table = editorBody(page).locator("table");
    await expect(table.locator("tr")).toHaveCount(3);
    await expect(table.locator("th")).toHaveCount(3);
    await expect.poll(() => readText(noteFile(vault, "표.html")), { timeout: 6000 }).toMatch(
      /<table>\s*<thead>\s*<tr>\s*<th data-align="center">이름<\/th>\s*<th data-align="center">값<\/th>\s*<th data-align="center"><\/th>/,
    );
  });

  test("열 너비를 바꾼 뒤 열을 더해도 표는 본문 폭에 맞고, 너비는 합 100 인 % 로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '폭');");
    await openNote(page, "폭");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");

    const block = editorBody(page).locator(".table-block");
    const before = await block.boundingBox();
    const box = await editorBody(page).locator("th").first().boundingBox();
    if (before === null || box === null) throw new Error("표가 보이지 않습니다");
    const edgeX = box.x + box.width;
    const middleY = box.y + box.height / 2;
    await page.mouse.move(edgeX - 20, middleY);
    await page.mouse.move(edgeX, middleY, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(edgeX + 120, middleY, { steps: 8 });
    await page.mouse.up();

    for (let count = 0; count < 3; count += 1) {
      await editorBody(page).locator("th").last().click({ button: "right" });
      await page.getByRole("menu", { name: "표" }).getByRole("menuitem", { name: "오른쪽에 열 추가" }).click();
    }
    await expect(block.locator("tr").first().locator("th")).toHaveCount(6);
    const fits = await block.evaluate((element) => {
      const table = element.querySelector("table") as HTMLElement;
      return { table: table.getBoundingClientRect().width, block: element.getBoundingClientRect().width, scroll: element.scrollWidth - element.clientWidth };
    });
    expect(Math.abs(fits.table - fits.block)).toBeLessThan(2);
    expect(fits.scroll).toBe(0);
    expect(Math.abs(fits.block - before.width)).toBeLessThan(2);

    await expect.poll(async () => {
      const html = await readText(noteFile(vault, "폭.html"));
      const first = /<tr>([\s\S]*?)<\/tr>/.exec(html)?.[1] ?? "";
      return [...first.matchAll(/data-width="(\d+)"/g)].reduce((sum, match) => sum + Number(match[1]), 0);
    }, { timeout: 6000 }).toBe(100);
  });

  test("칸 아래 여백이나 오른쪽 끝을 눌러도 그 칸에 커서가 가고, 세 번 누르면 그 칸을 고른다", async ({ page }) => {
    await seed(page, "await v.createNote('', '누르기');");
    await openNote(page, "누르기");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.type("짧은 칸");
    await page.keyboard.press("Tab");
    await page.keyboard.type("여러 줄로 넘어가도록 길게 길게 길게 길게 길게 길게 길게 길게 길게 쓴 칸");

    const cellIndexAtCaret = () =>
      page.evaluate(() => {
        const node = window.getSelection()?.anchorNode ?? null;
        const element = node instanceof Element ? node : node?.parentElement ?? null;
        const cell = element?.closest("th, td");
        return cell ? Array.from(document.querySelectorAll(".note-body .ProseMirror th, .note-body .ProseMirror td")).indexOf(cell) : -1;
      });
    const cell = editorBody(page).locator("td").first();
    const box = await cell.boundingBox();
    if (box === null) throw new Error("칸이 보이지 않습니다");
    for (const [x, y] of [[box.width / 2, box.height - 3], [box.width - 7, box.height / 2], [8, box.height - 2]] as const) {
      await page.mouse.click(box.x + x, box.y + y);
      await expect.poll(cellIndexAtCaret).toBe(3);
    }

    await cell.click({ clickCount: 3 });
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(1);
    await expect(cell).toHaveClass(/selectedCell/);
  });

  test("칸을 끌어 고르면 손을 뗀 뒤 고른 영역 가운데 위에 막대가 뜨고 정렬·배경색을 적용하며, 셀 합치기·나누기는 우클릭 메뉴에 있다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '막대');");
    await openNote(page, "막대");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");

    const cells = editorBody(page).locator("td");
    await cells.nth(0).click();
    await page.keyboard.type("가");
    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    await expect(bar).toHaveCount(0);

    const from = await cells.nth(0).boundingBox();
    const to = await cells.nth(1).boundingBox();
    if (from === null || to === null) throw new Error("칸이 보이지 않습니다");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(2);
    await expect(bar).toHaveCount(0);
    await page.mouse.up();
    await expect(bar).toBeVisible();
    const barBox = await bar.boundingBox();
    if (barBox === null) throw new Error("막대가 보이지 않습니다");
    // 고른 영역 가운데에 맞춘다. 본문 양옆 밖으로 나가면 그 끝에 붙는다
    const body = (await editorBody(page).boundingBox())!;
    const barCenter = barBox.x + barBox.width / 2;
    const selectionCenter = (from.x + to.x + to.width) / 2;
    if (Math.abs(barCenter - selectionCenter) >= 2) expect(barBox.x <= body.x + 1 || barBox.x + barBox.width >= body.x + body.width - 1).toBe(true);
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(from.y);

    await bar.getByRole("button", { name: "가운데 정렬" }).click();
    await expect(bar.getByRole("button", { name: "가운데 정렬" })).toHaveAttribute("aria-pressed", "true");
    await bar.getByRole("button", { name: "배경색" }).click();
    await bar.getByRole("menu", { name: "배경색" }).getByRole("menuitemradio", { name: "배경 노랑" }).click();
    await expect.poll(() => readText(noteFile(vault, "막대.html")), { timeout: 6000 }).toMatch(
      /<td data-align="center" data-bg="yellow">가<\/td>\s*<td data-align="center" data-bg="yellow"><\/td>/,
    );

    const menu = page.getByRole("menu", { name: "표" });
    await cells.nth(0).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "셀 합치기" }).click();
    await expect(editorBody(page).locator("td[colspan='2']")).toHaveCount(1);
    await editorBody(page).locator("td[colspan='2']").click({ button: "right" });
    await menu.getByRole("menuitem", { name: "셀 나누기" }).click();
    await expect(editorBody(page).locator("td[colspan='2']")).toHaveCount(0);

    await cells.last().click();
    await expect(bar).toHaveCount(0);
  });

  test("여러 열을 고르고 우클릭 메뉴의 열 너비 같게를 누르면 고른 열끼리 너비를 나누고, 한 열만 고르면 흐리게 까닭을 보인다", async ({ page, vault }) => {
    await seed(
      page,
      "const r = await v.createNote('', '같게'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id=\"' + n.id + '\"><h1>같게</h1><table><tbody><tr><td data-width=\"20\">가</td><td data-width=\"31\">나</td><td data-width=\"49\">다</td></tr></tbody></table></article>');",
    );
    await openNote(page, "같게");
    const cells = editorBody(page).locator("td");
    const menu = page.getByRole("menu", { name: "표" });
    await cells.nth(0).click({ button: "right" });
    const equalize = menu.getByRole("menuitem", { name: "열 너비 같게" });
    await expect(equalize).toHaveAttribute("aria-disabled", "true");
    await expect(equalize).toHaveAttribute("title", "열을 둘 이상 고르면 너비를 같게 할 수 있습니다");
    await page.keyboard.press("Escape");

    await cells.nth(1).click({ modifiers: ["Shift"] });
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(2);
    await cells.nth(1).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "열 너비 같게" }).click();
    await expect.poll(() => readText(noteFile(vault, "같게.html")), { timeout: 6000 }).toMatch(
      /<td data-width="26">가<\/td>\s*<td data-width="25">나<\/td>\s*<td data-width="49">다<\/td>/,
    );
  });

  test("Ctrl+클릭은 그 칸 하나를 고르고 막대를 띄운다. 링크 글자 위 Ctrl+클릭은 링크를 연다", async ({ page }) => {
    await seed(page, "await v.createNote('', '한 칸'); await v.createNote('', '대상 노트');");
    await openNote(page, "한 칸");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");

    const cells = editorBody(page).locator("td");
    await cells.nth(0).click();
    await page.keyboard.type("앞 글");
    await cells.nth(2).click({ modifiers: ["ControlOrMeta"] });
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(1);
    await expect(cells.nth(2)).toHaveClass(/selectedCell/);
    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    await expect(bar).toBeVisible();

    await cells.nth(1).click();
    await insertNoteLink(page, "대상", "대상 노트");
    await editorBody(page).locator("td a[href^='note://']").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".note-title")).toHaveValue("대상 노트");
  });

  test("여러 행·열을 고르고 우클릭하면 메뉴에 개수가 보이고, 그만큼 넣으며 되돌리기 한 번에 돌아간다", async ({ page }) => {
    // 표를 넣는 동작과 같은 되돌리기 묶음에 들지 않게 표가 든 노트로 시작한다
    await seed(
      page,
      "const r = await v.createNote('', '개수'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id=\"' + n.id + '\"><h1>개수</h1><table><thead><tr><th>가</th><th>나</th><th>다</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr><tr><td>4</td><td>5</td><td>6</td></tr></tbody></table></article>');",
    );
    await openNote(page, "개수");

    const cells = editorBody(page).locator("td");
    await cells.nth(0).click();
    await cells.nth(4).click({ modifiers: ["Shift"] });
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(4);
    await cells.nth(0).click({ button: "right" });
    const menu = page.getByRole("menu", { name: "표" });
    await expect(menu.getByRole("menuitem", { name: "위에 행 2개 추가" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "왼쪽에 열 2개 추가" })).toBeVisible();
    await menu.getByRole("menuitem", { name: "아래에 행 2개 추가" }).click();
    const rows = editorBody(page).locator("tr");
    await expect(rows).toHaveCount(5);

    await page.keyboard.press("ControlOrMeta+z");
    await expect(rows).toHaveCount(3);

    // 되돌리기는 고른 칸도 되살린다. 한 칸을 눌러 커서만 둔 뒤 연다
    await cells.nth(0).click();
    await cells.nth(0).click({ button: "right" });
    await expect(menu.getByRole("menuitem", { name: "위에 행 추가", exact: true })).toBeVisible();
  });

  test("표가 화면 맨 위에 붙어 고른 영역 위에 자리가 없으면 막대를 영역 아래에 띄운다", async ({ page }) => {
    await seed(page, "await v.createNote('', '맨 위');");
    await openNote(page, "맨 위");
    await editorBody(page).click();
    for (let line = 0; line < 40; line += 1) await page.keyboard.press("Enter");
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");
    for (let line = 0; line < 40; line += 1) await page.keyboard.press("Enter");

    const headers = editorBody(page).locator("th");
    await headers.nth(0).click();
    await headers.nth(1).click({ modifiers: ["Shift"] });
    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    await expect(bar).toBeVisible();

    await editorBody(page).locator("table").evaluate((table) => table.scrollIntoView({ block: "start" }));
    await expect.poll(async () => {
      const [barBox, cellBox] = await Promise.all([bar.boundingBox(), headers.nth(0).boundingBox()]);
      return barBox !== null && cellBox !== null && barBox.y >= cellBox.y + cellBox.height;
    }).toBe(true);
  });

  test("칸째로 고른 칸에서 끌기를 시작하면 내용을 옮기지 않고 여러 칸을 고른다", async ({ page }) => {
    await seed(page, "await v.createNote('', '고른 칸 끌기');");
    await openNote(page, "고른 칸 끌기");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");
    const cells = editorBody(page).locator("td");
    await cells.nth(0).click();
    await page.keyboard.type("0x0030");
    await cells.nth(0).click({ button: "right" });
    await page.keyboard.press("Escape");
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(1);
    // 고른 칸을 누르는 순간 칸째 고르기를 풀어 브라우저가 고른 글을 끌기 시작하지 않는다(누르기 기본 동작을 막는다)
    const pressBox = (await cells.nth(0).locator("p").boundingBox())!;
    const pressAllowed = await cells.nth(0).locator("p").evaluate((element, at) => element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: at.x, clientY: at.y })), { x: pressBox.x + 10, y: pressBox.y + pressBox.height / 2 });
    expect(pressAllowed).toBe(false);
    await page.mouse.up();
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(0);
    await cells.nth(0).click({ button: "right" });
    await page.keyboard.press("Escape");
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(1);

    const text = (await cells.nth(0).locator("p").boundingBox())!;
    const to = (await cells.nth(4).boundingBox())!;
    await page.mouse.move(text.x + 10, text.y + text.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(editorBody(page).locator(".selectedCell")).toHaveCount(4);
    await expect(cells.nth(0)).toHaveText("0x0030");
    await expect(cells.nth(4)).toHaveText("");
  });

  test("우클릭하면 그 칸을 골라 칸 서식 막대가 뜨고, 막대로 셀을 합쳐 정렬·배경색을 입힌 뒤 메뉴로 표를 지운다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '병합');");
    await openNote(page, "병합");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");

    const cells = editorBody(page).locator("td");
    await cells.nth(0).click();
    await page.keyboard.type("합칠 칸");
    await page.keyboard.down("Shift");
    await cells.nth(1).click();
    await page.keyboard.up("Shift");

    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    const menu = page.getByRole("menu", { name: "표" });
    await cells.nth(1).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "셀 합치기" }).click();
    await expect(editorBody(page).locator("td[colspan='2']")).toHaveCount(1);

    // 우클릭은 그 칸을 칸째로 골라 막대를 띄운다(한 칸이어도)
    await editorBody(page).locator("td[colspan='2']").click({ button: "right" });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: "가운데 정렬" }).click();
    await bar.getByRole("button", { name: "가운데 맞춤" }).click();
    await bar.getByRole("button", { name: "배경색" }).click();
    await bar.getByRole("menu", { name: "배경색" }).getByRole("menuitemradio", { name: "배경 노랑" }).click();
    await expect.poll(() => readText(noteFile(vault, "병합.html")), { timeout: 6000 }).toContain(
      '<td colspan="2" data-align="center" data-valign="middle" data-bg="yellow">합칠 칸</td>',
    );

    await editorBody(page).locator("td[colspan='2']").click({ button: "right" });
    await menu.getByRole("menuitem", { name: "셀 나누기" }).click();
    await expect(editorBody(page).locator("td[colspan='2']")).toHaveCount(0);

    await cells.first().click({ button: "right" });
    await menu.getByRole("menuitem", { name: "표 삭제" }).click();
    await expect(editorBody(page).locator("table")).toHaveCount(0);
  });

  test("머리글 행을 끄면 tbody 만 남는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '머리글');");
    await openNote(page, "머리글");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");
    await page.keyboard.type("첫 칸");
    await editorBody(page).locator("th").first().click({ button: "right" });
    await page.getByRole("menuitemcheckbox", { name: "머리글 행" }).click();
    await expect(editorBody(page).locator("th")).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "머리글.html")), { timeout: 6000 }).toMatch(/<table>\s*<tbody>\s*<tr>\s*<td[^>]*>첫 칸<\/td>/);
  });

  test("열 경계를 끌어 너비를 바꾸면 data-width(%) 로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '너비');");
    await openNote(page, "너비");
    await editorBody(page).click();
    await page.keyboard.type("/표");
    await page.keyboard.press("Enter");
    await page.keyboard.type("가");

    const box = await editorBody(page).locator("th").first().boundingBox();
    if (box === null) throw new Error("칸이 보이지 않습니다");
    const edgeX = box.x + box.width - 1;
    const middleY = box.y + box.height / 2;
    await page.mouse.move(edgeX - 20, middleY);
    await page.mouse.move(edgeX, middleY, { steps: 4 });
    await page.mouse.down();
    await page.mouse.move(edgeX - 80, middleY, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => readText(noteFile(vault, "너비.html")), { timeout: 6000 }).toMatch(/<th[^>]* data-width="\d+"[^>]*>가<\/th>/);
  });
});

test.describe("코드블록 언어", () => {
  test("새 코드블록은 Bash 로 시작한다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '명령');");
    await openNote(page, "명령");
    await editorBody(page).click();
    await page.keyboard.type("/코드");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("wsl --install");
    await expect(page.getByRole("button", { name: "코드 언어" })).toHaveText("Bash");
    await expect.poll(() => readText(noteFile(vault, "명령.html")), { timeout: 6000 }).toContain('<code data-lang="bash">wsl --install</code>');
  });

  test("창 아래쪽 코드블록에서 언어 목록을 열어도 잘리지 않는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '아래');");
    await openNote(page, "아래");
    await editorBody(page).click();
    for (let line = 0; line < 30; line += 1) await page.keyboard.press("Enter");
    await page.keyboard.type("/코드");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("ls");
    await page.getByRole("button", { name: "코드 언어" }).click();
    const list = page.getByRole("listbox", { name: "코드 언어" });
    await expect(list).toBeVisible();
    const box = await list.boundingBox();
    const viewport = page.viewportSize() ?? (await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })));
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.height);
    await list.getByRole("option", { name: "Python" }).click();
    await expect(page.getByRole("button", { name: "코드 언어" })).toHaveText("Python");
  });

  test("코드블록 안에서 Ctrl+Alt+L 로 언어 목록을 열고, 찾기 칸에 치고 Enter 로 바꾼다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '언어 단축키');");
    await openNote(page, "언어 단축키");
    await editorBody(page).click();
    await page.keyboard.type("/코드");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("print(1)");
    await page.keyboard.press("ControlOrMeta+Alt+l");
    await expect(page.getByRole("searchbox", { name: "코드 언어 찾기" })).toBeFocused();
    await page.keyboard.type("pyth");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "코드 언어" })).toHaveText("Python");
    await expect.poll(() => readText(noteFile(vault, "언어-단축키.html")), { timeout: 6000 }).toContain('<code data-lang="python">print(1)</code>');
  });
});

test.describe("구분선 색", () => {
  test("구분선 근처를 누르면 위에 색·삭제 단추가 뜨고, 고른 색이 data-color 로 저장된다. 우클릭 '선 색…' 으로 기본색에 돌린다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '선');");
    await openNote(page, "선");
    await editorBody(page).click();
    await page.keyboard.type("위");
    await page.keyboard.press("Enter");
    await page.keyboard.type("---");
    await page.keyboard.press("Enter");
    const rule = editorBody(page).locator("hr");
    await expect(rule).toHaveCount(1);
    const button = page.getByRole("button", { name: "선 색", exact: true });
    await expect(button).toHaveCount(0);

    // 선은 1px 이지만 조금 위를 눌러도 골라진다
    await rule.click({ position: { x: 100, y: -7 } });
    await button.click();
    await page.getByRole("button", { name: "파랑" }).click();
    await expect(rule).toHaveAttribute("data-color", "blue");
    await expect(rule).toHaveCSS("border-top-color", "rgb(28, 126, 214)");
    await expect.poll(() => readText(noteFile(vault, "선.html")), { timeout: 6000 }).toContain('<hr data-color="blue">');

    // 다른 곳을 누르면 단추가 사라진다
    await editorBody(page).locator("p").first().click();
    await expect(button).toHaveCount(0);

    await rule.click({ button: "right" });
    await page.getByRole("menuitem", { name: "선 색…" }).click();
    await page.getByRole("button", { name: "기본색" }).click();
    await expect(rule).not.toHaveAttribute("data-color");
    await expect.poll(() => readText(noteFile(vault, "선.html")), { timeout: 6000 }).not.toContain("data-color");

    await rule.click();
    await page.getByRole("button", { name: "구분선 삭제" }).click();
    await expect(rule).toHaveCount(0);
  });

  test("제목 바로 밑 구분선은 제목 밑줄처럼 붙는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '밑줄');");
    await openNote(page, "밑줄");
    await editorBody(page).click();
    await page.keyboard.type("# 제목");
    await page.keyboard.press("Enter");
    await page.keyboard.type("---");
    await page.keyboard.press("Enter");
    await page.keyboard.type("본문");
    const top = async (selector: string): Promise<{ top: number; bottom: number }> => {
      const box = await editorBody(page).locator(selector).boundingBox();
      if (box === null) throw new Error(`${selector} 가 보이지 않습니다`);
      return { top: box.y, bottom: box.y + box.height };
    };
    const [heading, rule, body] = [await top("h2"), await top("hr"), await top("hr + p")];
    // 본문 15px 의 0.4·0.5 배
    expect(rule.top - heading.bottom).toBeCloseTo(6, 0);
    expect(body.top - rule.bottom).toBeCloseTo(7.5, 0);
  });
});
