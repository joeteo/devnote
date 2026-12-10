import { expect, noteFile, rewriteFirstParagraph, seed, test, treeRow } from "./app.js";

/** 트리 우클릭 메뉴가 떠 있는 동안 트리를 다시 읽어도 고른 항목이 실행되는가(밖에서 Vault 파일이 바뀌는 일은 흔하다) */
test.describe("트리 우클릭 메뉴", () => {
  test("메뉴가 떠 있는 동안 트리를 다시 읽어도 누른 항목이 실행된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '메뉴 노트'); await v.createNote('', '바뀌는 노트');");
    for (let round = 0; round < 3; round += 1) {
      await treeRow(page, "메뉴 노트").click({ button: "right" });
      await expect(page.locator(".context-menu")).toBeVisible();
      await rewriteFirstParagraph(noteFile(vault, "바뀌는-노트.html"), `밖에서 바꿈 ${round}`);
      // 다시 읽기가 끝날 만큼 기다린다
      await page.waitForTimeout(600);
      await page.getByRole("menuitem", { name: "내보내기…" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });

  test("누르는 도중에 트리를 다시 읽어도 누른 항목이 실행된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '메뉴 노트'); await v.createNote('', '바뀌는 노트');");
    await treeRow(page, "메뉴 노트").click({ button: "right" });
    const box = (await page.getByRole("menuitem", { name: "내보내기…" }).boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.mouse.down();
    await rewriteFirstParagraph(noteFile(vault, "바뀌는-노트.html"), "누르는 도중");
    await page.waitForTimeout(600);
    await page.mouse.up();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("메뉴가 떠 있는 동안 트리를 다시 읽어도 키보드로 고른 항목이 그대로다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '메뉴 노트'); await v.createNote('', '바뀌는 노트');");
    await treeRow(page, "메뉴 노트").click({ button: "right" });
    const items = page.getByRole("menuitem");
    await expect(items.first()).toBeFocused();
    const exportAt = (await items.allTextContents()).findIndex((label) => label.startsWith("내보내기"));
    for (let step = 0; step < exportAt; step += 1) await page.keyboard.press("ArrowDown");
    await expect(items.nth(exportAt)).toBeFocused();
    await rewriteFirstParagraph(noteFile(vault, "바뀌는-노트.html"), "밖에서 바꿈");
    await page.waitForTimeout(600);
    await expect(items.nth(exportAt)).toBeFocused();
  });
});
