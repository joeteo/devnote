import { expect, openNote, seed, test, treeRow } from "./app.js";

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

  test("노트 우클릭 '복제' 로 같은 카테고리에 사본을 만들어 연다", async ({ page }) => {
    await seed(page, "await v.createNote('', '원본 노트');");
    await treeRow(page, "원본 노트").click({ button: "right" });
    await page.getByRole("menuitem", { name: "복제" }).click();
    await expect(treeRow(page, "원본 노트 (사본)")).toHaveClass(/selected/);
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("원본 노트 (사본)");
  });
});
