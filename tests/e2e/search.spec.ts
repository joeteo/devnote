import { editorBody, expect, seed, statusBar, test, treeRow } from "./app.js";

const SEED = `
  await v.createCategory('', '펌웨어');
  const make = async (cat, title, body) => {
    const r = await v.createNote(cat, title);
    const n = r.result.note;
    const html = await v.readNote(cat, n.fileName);
    await v.saveNote(cat, n.fileName, html.replace('</h1>', '</h1>' + body));
  };
  await make('펌웨어', '슬레이브 메모', '<p>클럭타이밍문제가 있었다</p><figure data-img="img_0123456789ab"><img src="x" width="1" height="1"><figcaption>파형 캡처</figcaption></figure>');
  await make('', '타이밍 정리', '<pre><code data-lang="c">timing_check();</code></pre>');
`;

test.describe("모든 노트에서 찾기", () => {
  test("Ctrl+Shift+F 로 열어 부분 일치로 찾고, 배지와 미리보기를 보이고, Enter 로 연다", async ({ page }) => {
    await seed(page, SEED);
    await page.keyboard.press("ControlOrMeta+Shift+F");
    const input = page.getByRole("textbox", { name: "모든 노트에서 찾기" });
    await expect(input).toBeFocused();
    await input.fill("타이밍");
    const results = page.locator(".search-results .search-hit");
    await expect(results).toHaveCount(2);
    await expect(results.first()).toContainText("타이밍 정리");
    await expect(results.nth(1)).toContainText("슬레이브 메모");
    await expect(results.first().locator(".search-hit-title em")).toHaveText("타이밍");
    await expect(results.nth(1).locator(".search-line .search-snippet em")).toHaveText("타이밍");
    await expect(results.nth(1).locator(".search-source")).toHaveCount(0);

    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("슬레이브 메모");
    // 검색을 닫으면 트리에서 그 노트가 펼쳐져 골라져 있다
    await input.press("Escape");
    await expect(treeRow(page, "슬레이브 메모")).toHaveClass(/selected/);
  });

  test("찾을 곳 칩(캡션·코드)과 현재 폴더 범위, 결과가 없으면 안내한다", async ({ page }) => {
    await seed(page, SEED);
    await page.locator(".left-search-entry").click();
    const input = page.getByRole("textbox", { name: "모든 노트에서 찾기" });
    const results = page.locator(".search-results .search-hit");
    const where = page.getByRole("radiogroup", { name: "찾을 곳" });
    await input.fill("파형");
    await where.getByRole("radio", { name: "캡션" }).click();
    await expect(results).toHaveCount(1);
    await expect(results.first().locator(".search-source")).toHaveText("캡션");
    await input.fill("timing");
    await where.getByRole("radio", { name: "코드" }).click();
    await expect(results).toHaveText([/타이밍 정리/]);
    await where.getByRole("radio", { name: "제목" }).click();
    await expect(results).toHaveCount(0);

    await where.getByRole("radio", { name: "모두" }).click();
    await input.fill("타이밍");
    await results.nth(1).click();
    await page.getByRole("radio", { name: "현재 폴더 (펌웨어)" }).click();
    await expect(results).toHaveCount(1);
    await expect(results.first()).toContainText("슬레이브 메모");

    await input.fill("없는낱말입니다");
    await expect(page.getByText("‘없는낱말입니다’에 맞는 노트가 없습니다.")).toBeVisible();
  });

  test("저장하면 바로 찾아지고, Esc 로 트리에 돌아간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '새 메모');");
    await treeRow(page, "새 메모").click();
    await editorBody(page).click();
    await page.keyboard.type("레지스터 맵을 정리했다");
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.keyboard.type("레지스터");
    await expect(page.locator(".search-results .search-hit")).toHaveText([/새 메모/]);
    await page.keyboard.press("Escape");
    await expect(treeRow(page, "새 메모")).toBeVisible();
    await expect(page.locator(".left-search-entry")).toBeVisible();
  });

  test("밖에서 노트 파일을 고치면 다시 색인되어 바로 찾아진다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '밖에서 고칠 노트');");
    const { readFile, writeFile } = await import("node:fs/promises");
    const file = vault + "/notes/밖에서-고칠-노트.html";
    await writeFile(file, (await readFile(file, "utf8")).replace("</h1>", "</h1><p>외부편집기에서추가한문장</p>"), "utf8");
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.keyboard.type("외부편집기");
    await expect(page.locator(".search-results .search-hit")).toHaveText([/밖에서 고칠 노트/], { timeout: 8000 });
  });

  test("현재 폴더는 트리에서 지금 고른 폴더를 따라간다", async ({ page }) => {
    await seed(page, "await v.createCategory('', 'B'); await v.createCategory('B', 'C'); await v.createCategory('', 'D'); await v.createNote('D', 'D 안 노트'); await v.createNote('B', 'B 안 노트');");
    const scope = page.getByRole("radiogroup", { name: "찾을 범위" }).getByRole("radio").nth(1);
    await treeRow(page, "D").click();
    await treeRow(page, "D 안 노트").click();
    await treeRow(page, "B").click();
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await expect(scope).toHaveText("현재 폴더 (B)");
    await scope.click();
    await page.keyboard.type("안 노트");
    await expect(page.locator(".search-results .search-hit")).toHaveText([/B 안 노트/]);

    // 트리로 돌아가 D 를 고르고 다시 열면 D 안에서 찾는다
    await page.keyboard.press("Escape");
    await treeRow(page, "D").click();
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await expect(scope).toHaveText("현재 폴더 (D)");
    await expect(page.locator(".search-results .search-hit")).toHaveText([/D 안 노트/]);
  });

  test("결과를 열면 노트에서 그 말이 있는 곳으로 가서 칠해 보이고, 초점은 결과 목록에 남는다", async ({ page }) => {
    const lines = Array.from({ length: 60 }, (_, i) => "<p>채우는 줄 " + i + "</p>").join("");
    await seed(page, `const r = await v.createNote('', '긴 노트'); const n = r.result.note; const html = await v.readNote('', n.fileName);
      await v.saveNote('', n.fileName, html.replace('</h1>', '</h1>' + ${JSON.stringify(lines)} + '<p>여기에 레지스터맵 설명</p><p>두 번째 레지스터맵</p>'));`);
    await page.keyboard.press("ControlOrMeta+Shift+F");
    const input = page.getByRole("textbox", { name: "모든 노트에서 찾기" });
    await input.fill("레지스터맵");
    const found = page.locator(".search-results .search-line");
    await expect(found).toHaveCount(2);
    // 두 번째 줄을 고르면 노트의 두 번째 자리로 간다. 찾기 줄은 뜨지 않는다
    await input.press("ArrowDown");
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(editorBody(page).locator(".find-match")).toHaveCount(2);
    await expect(editorBody(page).locator(".find-match.current")).toHaveText("레지스터맵");
    await expect(editorBody(page).locator(".find-match.current")).toBeInViewport();
    await expect(editorBody(page).locator("p", { has: page.locator(".find-match.current") })).toHaveText("두 번째 레지스터맵");
    await expect(page.locator(".find-bar")).toHaveCount(0);
    await expect(found.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(input).toBeFocused();
    // 편집기를 누르면 칠한 것이 사라진다
    await editorBody(page).locator("p").first().click();
    await expect(editorBody(page).locator(".find-match")).toHaveCount(0);
  });

  test("같은 내용의 줄이 여럿이면 누른 그 줄로 가고, 노트별로 접고 펼친다", async ({ page }) => {
    await seed(page, `const r = await v.createNote('', '같은 줄'); const n = r.result.note; const html = await v.readNote('', n.fileName);
      await v.saveNote('', n.fileName, html.replace('</h1>', '</h1><p>노트 앱</p><p>사이</p><p>노트 앱</p>'));`);
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.keyboard.type("노트 앱");
    const lines = page.locator(".search-results .search-line");
    await expect(lines).toHaveCount(2);
    await lines.nth(1).click();
    const current = editorBody(page).locator("p", { has: page.locator(".find-match.current") });
    await expect(current).toHaveText("노트 앱");
    expect(await current.evaluate((p) => [...p.parentElement!.children].indexOf(p))).toBe(2);
    await lines.nth(0).click();
    expect(await current.evaluate((p) => [...p.parentElement!.children].indexOf(p))).toBe(0);

    await expect(page.locator(".search-count")).toHaveText("2");
    await page.getByRole("button", { name: "접기", exact: true }).click();
    await expect(lines).toHaveCount(0);
    await page.getByRole("button", { name: "펼치기", exact: true }).click();
    await expect(lines).toHaveCount(2);
    await page.getByRole("button", { name: "모두 접기" }).click();
    await expect(lines).toHaveCount(0);
  });
});
