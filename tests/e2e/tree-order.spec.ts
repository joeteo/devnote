import type { Page } from "@playwright/test";
import { clicksPassAgain, expect, seed, test, treeRow } from "./app.js";

/** 한 줄을 다른 줄의 위(0.1)·가운데(0.5)·아래(0.9) 높이로 끌어 놓는다 */
async function dragTo(page: Page, from: string, to: string, ratio: number): Promise<void> {
  const source = (await treeRow(page, from).boundingBox())!;
  const target = (await treeRow(page, to).boundingBox())!;
  await page.mouse.move(source.x + 40, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + 50, source.y + source.height / 2 + 10, { steps: 4 });
  await page.mouse.move(target.x + 40, target.y + target.height * ratio, { steps: 12 });
  await page.mouse.up();
  await clicksPassAgain(page);
}

const labels = (page: Page) => page.locator(".tree-row .tree-label").allTextContents();

test.describe("트리 순서 바꾸기", () => {
  test("같은 폴더 안에서 줄 사이에 놓으면 그 자리로 가고, 다시 열어도 남는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '가'); await v.createNote('', '나'); await v.createNote('', '다');");
    await expect.poll(() => labels(page)).toEqual(["가", "나", "다"]);
    await dragTo(page, "다", "가", 0.1);
    await expect.poll(() => labels(page)).toEqual(["다", "가", "나"]);
    await dragTo(page, "다", "나", 0.9);
    await expect.poll(() => labels(page)).toEqual(["가", "나", "다"]);
    await dragTo(page, "가", "다", 0.9);
    await expect.poll(() => labels(page)).toEqual(["나", "다", "가"]);
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect.poll(() => labels(page)).toEqual(["나", "다", "가"]);
  });

  test("폴더와 노트를 섞어 둘 수 있고, 폴더 가운데에 놓으면 그 안으로 옮긴다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '폴더'); await v.createNote('', '노트 둘'); await v.createNote('', '노트 하나');");
    await expect.poll(() => labels(page)).toEqual(["폴더", "노트 둘", "노트 하나"]);
    await dragTo(page, "노트 하나", "폴더", 0.1);
    await expect.poll(() => labels(page)).toEqual(["노트 하나", "폴더", "노트 둘"]);
    await dragTo(page, "노트 둘", "폴더", 0.5);
    // 옮기면 그 폴더를 펼쳐 보인다
    await expect(treeRow(page, "노트 둘")).toHaveAttribute("aria-level", "2");
  });

  test("다른 폴더의 줄 사이에 놓으면 옮기면서 그 자리에 넣는다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '보관'); await v.createNote('보관', '안 둘째'); await v.createNote('보관', '안 첫째'); await v.createNote('', '밖 노트');");
    await treeRow(page, "보관").click();
    await expect.poll(() => labels(page)).toEqual(["보관", "안 둘째", "안 첫째", "밖 노트"]);
    await dragTo(page, "밖 노트", "안 첫째", 0.1);
    await expect.poll(() => labels(page)).toEqual(["보관", "안 둘째", "밖 노트", "안 첫째"]);
    await expect(treeRow(page, "밖 노트")).toHaveAttribute("aria-level", "2");
  });
});

test.describe("새 폴더 이름 칸", () => {
  test("항목이 많은 폴더에서도 이름 칸이 폴더가 생길 자리(맨 끝)에 보이고, 폴더가 그 자리에 생긴다", async ({ page }) => {
    await seed(page, "const folder = await v.createCategory('', '많은 폴더'); for (let i = 1; i <= 40; i += 1) await v.createNote(folder.path, '노트 ' + String(i).padStart(2, '0')); await v.createNote('', '밖 노트');");
    await treeRow(page, "많은 폴더").click();
    await treeRow(page, "많은 폴더").click({ button: "right" });
    await page.getByRole("menuitem", { name: "새 폴더" }).click();
    const input = page.getByRole("textbox", { name: "새 폴더 이름" });
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport();
    const order = await labels(page);
    // 이름 칸 줄은 이름이 없으니 목록에서 빠진다: 칸은 '노트 40' 과 '밖 노트' 사이
    expect(order.slice(-2)).toEqual(["노트 40", "밖 노트"]);
    await page.keyboard.type("새로 만든 폴더");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "새로 만든 폴더")).toBeInViewport();
    await expect.poll(async () => (await labels(page)).slice(-3)).toEqual(["노트 40", "새로 만든 폴더", "밖 노트"]);
  });

  test("맨 위에 만들면 이름 칸이 트리 맨 끝에 뜬다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '폴더'); await v.createNote('', '노트');");
    await page.locator(".tree-footer").getByRole("button", { name: "새 폴더" }).click();
    const draftIndex = await page.locator(".tree-row").evaluateAll((rows) => rows.findIndex((row) => row.classList.contains("draft")));
    expect(draftIndex).toBe(2);
  });
});

test.describe("폴더 정렬", () => {
  const seedFolder = "const f = await v.createCategory('', '장'); await v.createNote(f.path, '10장'); await v.createCategory(f.path, '하위'); await v.createNote(f.path, '가 메모'); await v.createNote(f.path, '2장');";

  test("하위 메뉴에서 고르면 폴더를 위에, 노트는 숫자를 숫자로 비교해 줄 세우고 접힌 폴더를 펼친다", async ({ page }) => {
    await seed(page, seedFolder);
    await treeRow(page, "장").click({ button: "right" });
    await page.getByRole("menuitem", { name: "정렬" }).hover();
    await page.getByRole("menuitem", { name: "제목 (가나다순)" }).click();
    await expect(page.locator(".context-menu")).toHaveCount(0);
    await expect.poll(() => labels(page)).toEqual(["장", "하위", "2장", "10장", "가 메모"]);
    await treeRow(page, "장").click({ button: "right" });
    await page.getByRole("menuitem", { name: "정렬" }).hover();
    await page.getByRole("menuitem", { name: "제목 (가나다 역순)" }).click();
    await expect.poll(() => labels(page)).toEqual(["장", "하위", "가 메모", "10장", "2장"]);
    // 한 번 줄 세우기다. 다시 열어도 그 순서이고, 끌어서 옮길 수 있다
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await expect.poll(() => labels(page)).toEqual(["장", "하위", "가 메모", "10장", "2장"]);
    await dragTo(page, "2장", "가 메모", 0.1);
    await expect.poll(() => labels(page)).toEqual(["장", "하위", "2장", "가 메모", "10장"]);
  });

  test("키보드: → 로 하위 메뉴를 열고 ← 로 닫고, Enter 로 고른다", async ({ page }) => {
    await seed(page, seedFolder);
    await treeRow(page, "장").click({ button: "right" });
    const sortItem = page.getByRole("menuitem", { name: "정렬" });
    await expect(page.getByRole("menuitem").first()).toBeFocused();
    while (!(await sortItem.evaluate((element) => element === document.activeElement))) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("menuitem", { name: "제목 (가나다순)" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("menuitem", { name: "제목 (가나다순)" })).toHaveCount(0);
    await expect(sortItem).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "제목 (가나다 역순)" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(() => labels(page)).toEqual(["장", "하위", "가 메모", "10장", "2장"]);
  });

  test("트리 빈 곳 우클릭으로 맨 위 항목을 정렬하고, 줄 세울 것이 둘이 안 되는 폴더에서는 정렬이 흐리다", async ({ page }) => {
    await seed(page, "await v.createNote('', '나'); await v.createCategory('', '혼자'); await v.createNote('', '가');");
    const tree = (await page.locator(".tree-scroll").boundingBox())!;
    await page.mouse.click(tree.x + tree.width / 2, tree.y + tree.height - 20, { button: "right" });
    await page.getByRole("menuitem", { name: "정렬" }).hover();
    await page.getByRole("menuitem", { name: "제목 (가나다순)" }).click();
    await expect.poll(() => labels(page)).toEqual(["혼자", "가", "나"]);
    await treeRow(page, "혼자").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "새 폴더" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "정렬" })).toBeDisabled();
  });

  test("하위 메뉴에서 다른 항목으로 옮기면 닫힌다", async ({ page }) => {
    await seed(page, seedFolder);
    await treeRow(page, "장").click({ button: "right" });
    await page.getByRole("menuitem", { name: "정렬" }).hover();
    await expect(page.getByRole("menuitem", { name: "제목 (가나다순)" })).toBeVisible();
    await page.getByRole("menuitem", { name: "새 노트" }).hover();
    await expect(page.getByRole("menuitem", { name: "제목 (가나다순)" })).toHaveCount(0);
  });
});
