import { expect, seed, test, treeRow } from "./app.js";

test.describe("트리 아래 단추 줄", () => {
  test("모두 접기·펼치기: 하나라도 펼쳐져 있으면 접고, 모두 접혀 있으면 하위까지 펼친다", async ({ page }) => {
    await seed(page, "const a = await v.createCategory('', '가'); const b = await v.createCategory(a.path, '가 하위'); await v.createNote(b.path, '깊은 노트'); const c = await v.createCategory('', '나'); await v.createNote(c.path, '나 노트');");
    const footer = page.locator(".tree-footer");
    const collapse = footer.getByRole("button", { name: "모두 접기" });
    const expand = footer.getByRole("button", { name: "모두 펼치기" });

    await treeRow(page, "나").click();
    await expect(treeRow(page, "나 노트")).toBeVisible();
    await collapse.click();
    await expect(treeRow(page, "나 노트")).toHaveCount(0);

    await expand.click();
    await expect(treeRow(page, "깊은 노트")).toBeVisible();
    await expect(treeRow(page, "나 노트")).toBeVisible();

    // 맨 위 폴더를 손으로 다 접으면 안쪽에 펼침이 남아 있어도 모두 접힌 것으로 본다
    await treeRow(page, "가").click();
    await treeRow(page, "나").click();
    await expect(expand).toBeVisible();
    await expand.click();
    await collapse.click();
    await treeRow(page, "가").click();
    await expect(treeRow(page, "가 하위")).toBeVisible();
    await expect(treeRow(page, "깊은 노트")).toHaveCount(0);
  });

  test("빈 Vault: 접기·펼치기는 눌리지 않고, 아래 아이콘으로 새 노트를 만든다", async ({ page }) => {
    await expect(page.getByText("노트가 없습니다. 아래 버튼으로 새 노트나 폴더를 만드세요.")).toBeVisible();
    await expect(page.locator(".tree-footer").getByRole("button", { name: "모두 펼치기" })).toBeDisabled();
    if (process.env.SHOTS !== undefined) await page.locator(".left-panel").screenshot({ path: process.env.SHOTS + "/real-empty.png" });
    await page.locator(".tree-footer").getByRole("button", { name: "새 노트" }).click();
    await expect(page.locator(".tree-row")).toHaveCount(1);
    await expect(page.getByText("노트가 없습니다.")).toHaveCount(0);
  });
});
