import { editorBody, expect, openNote, seed, test, treeRow } from "./app.js";

test.describe("작업 공간", () => {
  test("다시 열면 직전에 보던 노트가 열려 있고 트리에서 골라져 있다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '하드웨어'); await v.createNote('하드웨어', '버스'); await v.createNote('', '첫 노트');");
    await treeRow(page, "하드웨어").click();
    await openNote(page, "버스");
    await page.evaluate("location.reload()");
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("버스");
    await expect(page.locator(".tree-row.selected, .tree-row[aria-selected='true']")).toContainText("버스");
  });

  test("직전 노트가 지워졌으면 빈 화면 안내를 보인다", async ({ page }) => {
    await seed(page, "await v.createNote('', '지울 노트');");
    await openNote(page, "지울 노트");
    await page.evaluate("(async () => { const tree = await window.devnote.vault.tree(); const note = tree.children.find((n) => n.title === '지울 노트'); await window.devnote.vault.trashNote('', note.fileName); location.reload(); })()");
    await expect(page.getByText("트리에서 노트를 선택하거나 새 노트를 만드세요.")).toBeVisible();
  });

  test("트리에서 Ctrl+C·Ctrl+V 로 노트를 복사한다: 같은 폴더면 '(사본)', 다른 폴더면 원래 제목", async ({ page }) => {
    await seed(page, "await v.createCategory('', '보관'); await v.createNote('', '원본 노트');");
    await treeRow(page, "원본 노트").click();
    await page.locator(".tree").press("ControlOrMeta+c");
    await page.locator(".tree").press("ControlOrMeta+v");
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("원본 노트 (사본)");
    await expect(treeRow(page, "원본 노트 (사본)")).toHaveClass(/selected/);

    await treeRow(page, "보관").click({ button: "right" });
    await page.getByRole("menuitem", { name: "붙여넣기" }).click();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("원본 노트");
    await expect(page.locator(".tree-row.selected")).toHaveCount(1);
    await expect(treeRow(page, "원본 노트")).toHaveCount(2);
  });

  test("우클릭 메뉴로 복사한 뒤 키보드 Ctrl+V 로 붙인다. 메뉴로 이름 바꾸기를 고르면 그 칸에 초점이 남는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '메뉴 노트');");
    await treeRow(page, "메뉴 노트").click({ button: "right" });
    await page.getByRole("menuitem", { name: /^복사/ }).click();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(treeRow(page, "메뉴 노트 (사본)")).toBeVisible();

    await treeRow(page, "메뉴 노트").click({ button: "right" });
    await page.getByRole("menuitem", { name: /^이름 바꾸기/ }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText("바뀐 이름");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "바뀐 이름")).toBeVisible();
  });

test("트리에 초점이 있으면 방향키로 옮긴 노트가 Enter 없이 본문에 보이고, 초점은 트리에 남는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '가'); await v.createCategory('', '폴더'); await v.createNote('', '나'); await v.createNote('', '다');");
    const title = page.getByRole("textbox", { name: "노트 제목" });
    await treeRow(page, "가").click();
    await expect(title).toHaveValue("가");

    // 폴더 줄에서는 본문을 그대로 둔다
    await page.keyboard.press("ArrowDown");
    await expect(treeRow(page, "폴더")).toHaveClass(/selected/);
    await page.waitForTimeout(400);
    await expect(title).toHaveValue("가");

    await page.keyboard.press("ArrowDown");
    await expect(title).toHaveValue("나");
    await expect(page.locator(".tree")).toBeFocused();

    // 본문을 고치는 중의 방향키는 글 커서만 옮긴다
    await page.locator(".tree").press("ArrowUp");
    await expect(treeRow(page, "폴더")).toHaveClass(/selected/);
    await treeRow(page, "나").click();
    await expect(title).toHaveValue("나");
    await editorBody(page).click();
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(400);
    await expect(title).toHaveValue("나");
    await expect(treeRow(page, "나")).toHaveClass(/selected/);
  });

  test("Shift+클릭과 Shift+↓ 로 이어진 노트를 한꺼번에 고른다", async ({ page }) => {
    await seed(page, "for (const t of ['가', '나', '다', '라']) await v.createNote('', t);");
    await treeRow(page, "가").click();
    await treeRow(page, "다").click({ modifiers: ["Shift"] });
    await expect(page.locator(".tree-row.selected")).toHaveCount(3);
    await page.keyboard.press("Shift+ArrowDown");
    await expect(page.locator(".tree-row.selected")).toHaveCount(4);
    await treeRow(page, "나").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".tree-row.selected")).toHaveCount(3);
  });

  test("왼쪽 패널 경계를 끌어 폭을 바꾸고, 다시 열어도 남으며, 두 번 누르면 기본 폭", async ({ page }) => {
    const panel = page.locator(".left-panel");
    const handle = page.getByRole("separator", { name: "왼쪽 패널 폭" });
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + 3, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 103, box.y + 300, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(360);
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect.poll(() => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(360);
    await handle.dblclick();
    await expect.poll(() => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width))).toBe(260);
  });

  test("오른쪽 패널 경계를 끌어 폭을 바꾸고, 본문 칸을 남기며, 다시 열어도 남고, 두 번 누르면 기본 폭", async ({ page }) => {
    const panel = page.getByRole("complementary", { name: "보조 패널" });
    const handle = page.getByRole("separator", { name: "오른쪽 패널 폭" });
    const width = () => panel.evaluate((element) => Math.round(element.getBoundingClientRect().width));
    const drag = async (by: number): Promise<void> => {
      const box = (await handle.boundingBox())!;
      await page.mouse.move(box.x + 3, box.y + 300);
      await page.mouse.down();
      await page.mouse.move(box.x + 3 + by, box.y + 300, { steps: 5 });
      await page.mouse.up();
    };
    // 왼쪽으로 끌면 넓어진다
    await drag(-60);
    await expect.poll(width).toBe(308);
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect.poll(width).toBe(308);
    // 아무리 끌어도 본문 칸(400px)은 남는다. 이 창에서 남는 폭이 패널 최대(480)보다 작으면 거기서 멈춘다
    await drag(-400);
    const room = (await page.evaluate("window.innerWidth")) as number - 260 - 400;
    await expect.poll(width).toBe(Math.max(200, Math.min(480, room)));
    await handle.dblclick();
    await expect.poll(width).toBe(248);
  });

  test("오른쪽 패널을 접어 두면 다시 열어도 접혀 있다", async ({ page }) => {
    await page.getByRole("button", { name: "패널 접기" }).click();
    await expect(page.getByRole("separator", { name: "오른쪽 패널 폭" })).toHaveCount(0);
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect(page.getByRole("button", { name: "패널 펼치기" })).toBeVisible();
    await page.getByRole("button", { name: "패널 펼치기" }).click();
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect(page.getByRole("button", { name: "패널 접기" })).toBeVisible();
  });

  test("펼친 폴더를 기억해 다시 열어도 그대로 펼쳐져 있다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '가'); await v.createCategory('가', '나'); await v.createNote('가/나', '깊은 노트'); await v.createCategory('', '다'); await v.createNote('다', '다른 노트');");
    await treeRow(page, "가").click();
    await treeRow(page, "나").click();
    await expect(treeRow(page, "깊은 노트")).toBeVisible();
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect(treeRow(page, "깊은 노트")).toBeVisible();
    await expect(treeRow(page, "다른 노트")).toHaveCount(0);
  });
});
