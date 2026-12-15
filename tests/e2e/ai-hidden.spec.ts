import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, test, treeRow, typeAtEnd } from "./app.js";
import type { Page } from "@playwright/test";

async function chooseFromMenu(page: Page, row: string, item: string): Promise<void> {
  await treeRow(page, row).click({ button: "right" });
  await page.getByRole("menuitem", { name: item }).click();
}

test.describe("AI에게 숨기기", () => {
  test("메뉴로 노트를 숨기면 아이콘과 알림이 뜨고 파일에 남는다. 다시 보이게 한다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '계정 정보');");
    const icon = treeRow(page, "계정 정보").getByRole("img", { name: "AI에게 숨김" });
    await expect(icon).toHaveCount(0);

    await chooseFromMenu(page, "계정 정보", "AI에게 숨기기");
    await expect(icon).toBeVisible();
    await expect(statusBar(page)).toContainText("AI의 목록과 검색에서 뺐습니다.");
    expect(await readText(noteFile(vault, "계정-정보.html"))).toContain('data-ai="hidden"');

    await chooseFromMenu(page, "계정 정보", "AI에게 숨기기 해제");
    await expect(icon).toHaveCount(0);
    expect(await readText(noteFile(vault, "계정-정보.html"))).not.toContain("data-ai");
  });

  test("열어 둔 노트를 숨긴 뒤 이어서 쳐도 숨김이 남는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '열린 노트');");
    await openNote(page, "열린 노트");
    await editorBody(page).click();
    await page.keyboard.insertText("앞 글");
    await chooseFromMenu(page, "열린 노트", "AI에게 숨기기");
    await expect(treeRow(page, "열린 노트").getByRole("img", { name: "AI에게 숨김" })).toBeVisible();

    await typeAtEnd(page, " 이어 쓴 글");
    await expect.poll(() => readText(noteFile(vault, "열린-노트.html"))).toContain("이어 쓴 글");
    expect(await readText(noteFile(vault, "열린-노트.html"))).toContain('data-ai="hidden"');
  });

  test("폴더를 숨기면 안쪽 항목의 메뉴가 흐리고 아이콘은 폴더에만 있다", async ({ page }) => {
    await seed(page, "const c = await v.createCategory('', '회사'); await v.createNote(c.path, '회의');");
    await chooseFromMenu(page, "회사", "AI에게 숨기기");
    await expect(treeRow(page, "회사").getByRole("img", { name: "AI에게 숨김" })).toBeVisible();

    await treeRow(page, "회사").click();
    await expect(treeRow(page, "회의").getByRole("img", { name: "AI에게 숨김" })).toHaveCount(0);
    await treeRow(page, "회의").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "AI에게 숨기기 해제" })).toBeDisabled();
  });
});
