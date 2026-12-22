import type { Page } from "@playwright/test";
import { clicksPassAgain, dragRow, editorBody, expect, seed, statusBar, test, treeRow } from "./app.js";

/** 트리 작업 되돌리기: 트리에 초점이 있을 때 Ctrl+Z 가 트리에서 한 마지막 작업을 되돌린다 */

const labels = (page: Page) => page.locator(".tree-row .tree-label").allTextContents();

async function undo(page: Page): Promise<void> {
  await page.locator("[role=tree]").focus();
  await page.keyboard.press("ControlOrMeta+z");
}

async function rename(page: Page, from: string, to: string): Promise<void> {
  await treeRow(page, from).click();
  await page.keyboard.press("F2");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(to);
  await page.keyboard.press("Enter");
  await expect(treeRow(page, to)).toBeVisible();
}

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

const introOf = (page: Page, title: string) =>
  page.evaluate(async (folder) => {
    const root = (await (window as unknown as { devnote: { vault: { tree(): Promise<{ children: { title: string; introNoteId?: string | null }[] }> } } }).devnote.vault.tree());
    return root.children.find((child) => child.title === folder)?.introNoteId ?? null;
  }, title);

test.describe("트리 되돌리기", () => {
  test("노트·폴더 이름 바꾸기를 되돌린다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '폴더 이름'); await v.createNote('', '처음 이름');");
    await rename(page, "처음 이름", "바꾼 이름");
    await undo(page);
    await expect(treeRow(page, "처음 이름")).toBeVisible();
    await expect(statusBar(page)).toContainText("이름 바꾸기를 되돌렸습니다");
    await rename(page, "폴더 이름", "바꾼 폴더");
    await undo(page);
    await expect(treeRow(page, "폴더 이름")).toBeVisible();
  });

  test("폴더 이름을 바꾸면 실제 폴더가 바뀌고 펼침·편집 중인 글이 남으며, 앞서 한 옮기기도 되돌린다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '보관'); await v.createCategory('보관', '하위'); await v.createNote('보관/하위', '깊은 노트'); await v.createNote('', '옮길 노트');");
    await treeRow(page, "보관").click();
    await treeRow(page, "하위").click();
    await dragRow(page, "옮길 노트", "보관");
    await expect(treeRow(page, "옮길 노트")).toHaveAttribute("aria-level", "2");
    await treeRow(page, "깊은 노트").click();
    await editorBody(page).click();
    await page.keyboard.type("저장 전에 쓴 글");

    await treeRow(page, "보관").click({ button: "right" });
    await page.getByRole("menuitem", { name: "이름 바꾸기" }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("새 보관");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "새 보관")).toHaveClass(/selected/);
    await expect(treeRow(page, "깊은 노트")).toBeVisible();
    const read = (path: string) => page.evaluate((folder) => (window as unknown as { devnote: { vault: { readNote(path: string, file: string): Promise<string> } } }).devnote.vault.readNote(folder, "깊은-노트.html"), path);
    expect(await read("새-보관/하위")).toContain("저장 전에 쓴 글");

    await undo(page);
    await expect(treeRow(page, "보관")).toBeVisible();
    expect(await read("보관/하위")).toContain("저장 전에 쓴 글");
    await expect(treeRow(page, "깊은 노트")).toBeVisible();
    await undo(page);
    await expect(treeRow(page, "옮길 노트")).toHaveAttribute("aria-level", "1");
  });

  test("다른 폴더로 옮긴 것과 줄 사이로 옮긴 것을 원래 폴더와 자리로 되돌린다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '보관'); for (const t of ['가', '나', '다']) await v.createNote('', t);");
    await expect.poll(() => labels(page)).toEqual(["보관", "가", "나", "다"]);
    await dragRow(page, "나", "보관");
    await expect(treeRow(page, "나")).toHaveAttribute("aria-level", "2");
    await undo(page);
    await expect(treeRow(page, "나")).toHaveAttribute("aria-level", "1");
    await expect.poll(() => labels(page)).toEqual(["보관", "가", "나", "다"]);

    await dragTo(page, "다", "보관", 0.1);
    await expect.poll(() => labels(page)).toEqual(["다", "보관", "가", "나"]);
    await undo(page);
    await expect.poll(() => labels(page)).toEqual(["보관", "가", "나", "다"]);
  });

  test("정렬을 되돌린다", async ({ page }) => {
    await seed(page, "for (const t of ['다', '가', '나']) await v.createNote('', t);");
    const tree = (await page.locator(".tree-scroll").boundingBox())!;
    await page.mouse.click(tree.x + tree.width / 2, tree.y + tree.height - 20, { button: "right" });
    await page.getByRole("menuitem", { name: "정렬" }).hover();
    await page.getByRole("menuitem", { name: "제목 (가나다순)" }).click();
    await expect.poll(() => labels(page)).toEqual(["가", "나", "다"]);
    await undo(page);
    await expect.poll(() => labels(page)).toEqual(["다", "가", "나"]);
    await expect(statusBar(page)).toContainText("정렬을 되돌렸습니다");
  });

  test("붙여넣기·새 폴더·새 노트를 되돌리면 만든 것이 휴지통으로 간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '원본');");
    await treeRow(page, "원본").click();
    await page.keyboard.press("ControlOrMeta+c");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(treeRow(page, "원본 (사본)")).toBeVisible();
    await undo(page);
    await expect(treeRow(page, "원본 (사본)")).toHaveCount(0);
    await expect(statusBar(page)).toContainText("붙여넣기를 되돌렸습니다");

    await page.locator(".tree-footer").getByRole("button", { name: "새 폴더" }).click();
    await page.keyboard.type("새로 만든 폴더");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "새로 만든 폴더")).toBeVisible();
    await undo(page);
    await expect(treeRow(page, "새로 만든 폴더")).toHaveCount(0);

    await page.locator(".tree-footer").getByRole("button", { name: "새 노트" }).click();
    await expect(treeRow(page, "제목 없음")).toBeVisible();
    // 노트가 다 열리면 제목 칸이 초점을 가져간다. 그 전에 트리로 옮기면 Ctrl+Z 가 제목 칸으로 간다
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toBeFocused();
    await undo(page);
    await expect(treeRow(page, "제목 없음")).toHaveCount(0);
    await expect(page.locator(".note-body .ProseMirror")).toHaveCount(0);

    const trash = await page.evaluate("window.devnote.vault.trashEntries().then((entries) => entries.map((entry) => entry.title).sort())");
    expect(trash).toEqual(["새로 만든 폴더", "원본 (사본)", "제목 없음"]);
  });

  test("새 노트에 편집기 제목 칸으로 이름을 붙여도 트리 Ctrl+Z 한 번에 새 노트가 휴지통으로 간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '있던 노트');");
    await page.locator(".tree-footer").getByRole("button", { name: "새 노트" }).click();
    await expect(treeRow(page, "제목 없음")).toBeVisible();
    // 제목 칸이 초점을 받은 뒤에 친다(느린 기기에서는 노트가 열리는 동안 친 글자가 제목 칸에 들지 않는다)
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toBeFocused();
    // 제목 칸은 트리 작업이 아니어서 트리 되돌리기에 쌓이지 않는다
    await page.keyboard.type("새 제목");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "새 제목")).toBeVisible();
    await treeRow(page, "있던 노트").click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(treeRow(page, "새 제목")).toHaveCount(0);
    await expect(statusBar(page)).toContainText("새 노트 만들기를 되돌렸습니다");
  });

  test("트리 아래 빈 곳을 눌러도 트리에 초점이 가서 Ctrl+Z 로 되돌린다", async ({ page }) => {
    await seed(page, "for (const t of ['가', '나']) await v.createNote('', t);");
    await treeRow(page, "나").click();
    await page.keyboard.press("Delete");
    await expect(treeRow(page, "나")).toHaveCount(0);
    // 초점을 본문으로 옮겨 둔다
    await treeRow(page, "가").click();
    await editorBody(page).click();
    const tree = (await page.locator(".tree-scroll").boundingBox())!;
    await page.mouse.click(tree.x + tree.width / 2, tree.y + tree.height - 20);
    await expect(page.locator("[role=tree]")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(treeRow(page, "나")).toBeVisible();

    await page.locator(".tree-footer").getByRole("button", { name: "새 노트" }).click();
    await expect(treeRow(page, "제목 없음")).toBeVisible();
    // 새 노트는 제목 칸에 초점을 준다. 그 뒤에 빈 곳을 누른다(사람이 누르는 순서)
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toBeFocused();
    await page.mouse.click(tree.x + tree.width / 2, tree.y + tree.height - 20);
    await expect(page.locator("[role=tree]")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(treeRow(page, "제목 없음")).toHaveCount(0);
  });

  test("여럿을 지워 확인 창을 거친 뒤에도 트리에 초점이 남아 Ctrl+Z 로 되돌린다", async ({ page }) => {
    await seed(page, "for (const t of ['가', '나', '다']) await v.createNote('', t);");
    await treeRow(page, "가").click();
    await treeRow(page, "나").click({ modifiers: ["ControlOrMeta"] });
    await page.keyboard.press("Delete");
    await page.getByRole("alertdialog").getByRole("button", { name: "휴지통으로 옮기기" }).click();
    await expect(treeRow(page, "나")).toHaveCount(0);
    await expect(page.locator("[role=tree]")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => labels(page)).toEqual(["가", "나", "다"]);
  });

  test("폴더 노트 추가하기·지우기를 되돌린다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '소개 폴더');");
    // 앱이 작업을 마치고 되돌리기를 쌓은 뒤에 Ctrl+Z 를 누른다. Vault 에 반영된 것만 보고 누르면 앞의 작업을 되돌린다
    // 추가는 폴더 노트가 편집기에 열리면, 지우기는 끝 알림이 뜨면 마친 것이다
    await treeRow(page, "소개 폴더").click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더 노트 추가하기" }).click();
    await expect(editorBody(page)).toBeVisible();
    await expect.poll(() => introOf(page, "소개 폴더")).not.toBeNull();
    await undo(page);
    await expect.poll(() => introOf(page, "소개 폴더")).toBeNull();
    await expect(editorBody(page)).toHaveCount(0);

    await treeRow(page, "소개 폴더").click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더 노트 추가하기" }).click();
    await expect(editorBody(page)).toBeVisible();
    await expect.poll(() => introOf(page, "소개 폴더")).not.toBeNull();
    const intro = await introOf(page, "소개 폴더");
    await treeRow(page, "소개 폴더").click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더 노트 지우기" }).click();
    await expect(statusBar(page)).toContainText("폴더 노트를 휴지통으로 옮겼습니다");
    await expect.poll(() => introOf(page, "소개 폴더")).toBeNull();
    await undo(page);
    await expect.poll(() => introOf(page, "소개 폴더")).toBe(intro);
  });

  test("마지막 작업부터 되돌리고, 그사이 없어진 항목은 되돌리지 못했다고 알린다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '보관'); await v.createNote('', '옮길 노트'); await v.createNote('', '이름 노트');");
    await dragRow(page, "옮길 노트", "보관");
    await expect(treeRow(page, "옮길 노트")).toHaveAttribute("aria-level", "2");
    await rename(page, "이름 노트", "새 이름");
    await undo(page);
    await expect(treeRow(page, "이름 노트")).toBeVisible();
    await expect(treeRow(page, "옮길 노트")).toHaveAttribute("aria-level", "2");
    // 트리 밖(AI 등)에서 지운다
    await page.evaluate("window.devnote.vault.tree().then((root) => root.children.find((child) => child.title === '보관')).then((folder) => window.devnote.vault.trashNote(folder.path, folder.children[0].fileName))");
    await undo(page);
    await expect(statusBar(page)).toContainText("되돌리지 못했습니다");
  });
});
