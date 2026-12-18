import { editorBody, expect, openNote, seed, statusBar, test, treeRow } from "./app.js";

test.describe("폴더 노트", () => {
  test("폴더 우클릭으로 추가하면 폴더 이름의 노트가 열리고, 트리에는 따로 보이지 않고 폴더에 아이콘이 붙는다. 줄은 펼치고 접기만, 아이콘이 폴더 노트를 연다", async ({ page }) => {
    await seed(page, "const f = await v.createCategory('', '개발 환경'); await v.createNote(f.path, 'WSL'); await v.createNote('', '다른 노트');");
    await treeRow(page, "개발 환경").click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더 노트 추가하기" }).click();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("개발 환경");
    await expect(treeRow(page, "개발 환경").locator(".tree-folder-note")).toBeVisible();
    await expect(page.locator(".tree-row .tree-label").filter({ hasText: /^개발 환경$/ })).toHaveCount(1);
    await expect(treeRow(page, "WSL")).toBeVisible();

    await editorBody(page).click();
    await page.keyboard.type("이 폴더는 개발 환경을 모은다");
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });

    // 다른 노트를 열었다가 폴더 노트 아이콘을 누르면 폴더 노트가 다시 열린다
    await openNote(page, "다른 노트");
    await treeRow(page, "개발 환경").locator(".tree-folder-note").click();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("개발 환경");
    await expect(editorBody(page)).toContainText("이 폴더는 개발 환경을 모은다");
    // 폴더 이름을 누르면 접고 펼치기만 하고 연 노트는 그대로다
    await treeRow(page, "개발 환경").locator(".tree-label").click();
    await expect(treeRow(page, "WSL")).toHaveCount(0);
    await treeRow(page, "개발 환경").locator(".tree-label").click();
    await expect(treeRow(page, "WSL")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("개발 환경");
  });

  test("글 끝 '이 폴더 안' 에 바로 아래 항목이 보이고 누르면 연다. 제목을 고치면 폴더 이름이 바뀐다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '하드웨어'); await v.createNote('하드웨어', 'I2C'); await v.createCategory('하드웨어', '보드'); await v.createFolderNote('하드웨어');");
    await treeRow(page, "하드웨어").locator(".tree-folder-note").click();
    const contents = page.getByRole("region", { name: "이 폴더 안" });
    await expect(contents.getByRole("heading")).toHaveText("이 폴더 안 폴더 1 · 노트 1");
    // 위치 표시는 부모까지만(맨 위 폴더라 없다). 같은 이름이 두 줄 보이지 않는다
    await expect(page.locator(".breadcrumb")).toHaveCount(0);
    await expect(contents.getByRole("button")).toHaveText([/I2C/, /보드/]);
    await expect(contents.locator(".folder-entry-count")).toHaveAttribute("title", "노트 0개 (하위 폴더 포함)");
    const title = page.getByRole("textbox", { name: "노트 제목" });
    await title.fill("하드웨어 정리");
    await title.press("Enter");
    await expect(treeRow(page, "하드웨어 정리")).toBeVisible();
    await contents.getByRole("button", { name: /I2C/ }).click();
    await expect(title).toHaveValue("I2C");
  });

  test("폴더 노트가 있는 폴더는 우클릭으로 열고 노트 ID 를 복사한다. 빈 폴더도 꺾쇠를 그린다", async ({ page, app }) => {
    await seed(page, "await v.createCategory('', '빈 폴더'); await v.createCategory('', '소개'); await v.createFolderNote('소개'); const full = await v.createCategory('', '채운 폴더'); await v.createNote(full.path, '안의 노트');");
    // 빈 폴더와 폴더 노트만 있는 폴더도 폴더로 보이게 꺾쇠를 그린다
    for (const title of ["빈 폴더", "소개", "채운 폴더"]) await expect(treeRow(page, title).locator(".tree-chevron svg")).toHaveCount(1);

    await treeRow(page, "빈 폴더").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "노트 ID 복사" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await treeRow(page, "소개").click({ button: "right" });
    await page.getByRole("menuitem", { name: "노트 ID 복사" }).click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toMatch(/^소개 \(n_[0-9a-f]{12}\)$/);
    await treeRow(page, "소개").click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더 노트 열기" }).click();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("소개");
  });

  test("폴더 노트 지우기는 휴지통으로 보내고 아이콘이 사라진다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '임시'); await v.createFolderNote('임시');");
    await expect(treeRow(page, "임시").locator(".tree-folder-note")).toBeVisible();
    await treeRow(page, "임시").click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더 노트 지우기" }).click();
    await expect(treeRow(page, "임시").locator(".tree-folder-note")).toHaveCount(0);
    await expect(statusBar(page)).toContainText("폴더 노트를 휴지통으로 옮겼습니다");
  });

  test("검색 결과에서 폴더 노트는 '폴더 노트' 로 밝히고 경로는 부모까지만", async ({ page }) => {
    await seed(page, "const p = await v.createCategory('', '제품'); const f = await v.createCategory(p.path, '하드웨어'); await v.createFolderNote(f.path);");
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.keyboard.type("하드웨어");
    const hit = page.locator(".search-results .search-hit").first();
    await expect(hit.locator(".search-folder-note")).toHaveText("폴더 노트");
    await expect(hit.locator(".search-hit-path")).toHaveText("제품");
  });
});
