import { expect, noteFile, REVEAL_LABEL, rewriteFirstParagraph, seed, test, treeRow } from "./app.js";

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
    // ↓ 는 흐린 항목을 건너뛴다. 닿을 때까지 누른다
    for (let step = 0; step < exportAt && !(await items.nth(exportAt).evaluate((element) => element === document.activeElement)); step += 1) await page.keyboard.press("ArrowDown");
    await expect(items.nth(exportAt)).toBeFocused();
    await rewriteFirstParagraph(noteFile(vault, "바뀌는-노트.html"), "밖에서 바꿈");
    await page.waitForTimeout(600);
    await expect(items.nth(exportAt)).toBeFocused();
  });

  test("노트·폴더·빈 곳 메뉴의 묶음과 순서가 정해져 있고, 복사한 노트가 없으면 붙여넣기가 흐리다", async ({ page }) => {
    await seed(page, "await v.createNote('', '노트'); await v.createCategory('', '폴더');");
    const groups = async (): Promise<readonly (readonly string[])[]> => {
      const entries = await page.locator(".context-menu > *").evaluateAll((elements) => elements.map((element) => (element.getAttribute("role") === "separator" ? null : (element.querySelector("span")?.textContent ?? ""))));
      return entries.reduce<string[][]>((all, label) => (label === null ? [...all, []] : [...all.slice(0, -1), [...(all.at(-1) ?? []), label]]), [[]]);
    };
    const paste = page.getByRole("menuitem", { name: "붙여넣기" });

    await treeRow(page, "노트").click({ button: "right" });
    expect(await groups()).toEqual([
      ["우측 분할로 열기", "하단 분할로 열기"],
      ["복사", "붙여넣기", "ID 복사"],
      ["즐겨찾기 추가", "AI에게 숨기기"],
      ["가로 페이지로", "페이지 구분 표시"],
      ["버전 기록", "내보내기…", REVEAL_LABEL],
      ["이름 바꾸기", "휴지통으로"],
    ]);
    await expect(paste).toBeDisabled();
    await page.getByRole("menuitem", { name: /^복사/ }).click();

    await treeRow(page, "폴더").click({ button: "right" });
    expect(await groups()).toEqual([
      ["새 노트", "새 폴더", "폴더 노트 추가하기"],
      ["붙여넣기", "경로 복사"],
      ["정렬", "AI에게 숨기기"],
      ["내보내기…", REVEAL_LABEL],
      ["이름 바꾸기", "휴지통으로"],
    ]);
    await expect(paste).toBeEnabled();
    await page.keyboard.press("Escape");

    const tree = (await page.locator(".tree-scroll").boundingBox())!;
    await page.mouse.click(tree.x + tree.width / 2, tree.y + tree.height - 20, { button: "right" });
    expect(await groups()).toEqual([["새 노트", "새 폴더"], ["붙여넣기"], ["정렬"]]);
    await expect(paste).toBeEnabled();
  });
});
