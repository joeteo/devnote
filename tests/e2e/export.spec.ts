import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { caretKeys, editorBody, expect, exportFolder, openNote, pasteImage, seed, statusBar, test, treeRow } from "./app.js";

test.describe("내보내기", () => {
  test("노트 우클릭 → HTML: 외부 파일 없이 열리는 파일 하나, 상태바에 '폴더 열기'", async ({ page, vault }) => {
    await seed(page, "const f = await v.createCategory('', '개발'); await v.createNote(f.path, 'WSL2 세팅');");
    await treeRow(page, "개발").click();
    await openNote(page, "WSL2 세팅");
    await editorBody(page).click();
    await page.keyboard.type("## 사전 조건");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Hyper-V 를 켠다");
    await pasteImage(page, 320, 180);
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });

    await treeRow(page, "WSL2 세팅").click({ button: "right" });
    await page.getByRole("menuitem", { name: "내보내기…" }).click();
    const dialog = page.getByRole("dialog", { name: "내보내기" });
    await expect(dialog.locator(".export-scope-name")).toHaveText("WSL2 세팅");
    await expect(dialog.locator(".export-scope-count")).toHaveText("노트 1개");
    await dialog.getByRole("radio", { name: /HTML/ }).check();
    await dialog.getByRole("button", { name: "내보내기…" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(statusBar(page)).toContainText("WSL2 세팅.html 파일로 내보냈습니다.", { timeout: 15000 });
    await expect(statusBar(page).getByRole("button", { name: "폴더 열기" })).toBeVisible();
    // 알림은 저절로 사라지고, ✕ 로 바로 닫을 수도 있다
    await statusBar(page).getByRole("button", { name: "알림 닫기" }).click();
    await expect(statusBar(page)).not.toContainText("파일로 내보냈습니다");

    const html = await readFile(join(exportFolder(vault), "WSL2 세팅.html"), "utf8");
    expect(html).toContain('<h1 class="note-title">WSL2 세팅</h1>');
    expect(html).toContain("사전 조건");
    expect(html).toContain('<img src="data:image/png;base64,');
    expect(html).toContain('font-family:"Pretendard Variable"');
    // 목차는 고를 때만 붙는다
    expect(html).not.toContain('<nav class="export-toc"');
    expect(html).not.toMatch(/(src|href)="https?:\/\/(?!example)/);
  });

  test("폴더 → PDF: 폴더 노트가 첫 장이고 하위 폴더까지, 여러 노트를 한 파일로", async ({ page, vault }) => {
    await seed(
      page,
      "const f = await v.createCategory('', '펌웨어'); await v.createFolderNote(f.path); await v.createNote(f.path, 'I2C'); const s = await v.createCategory(f.path, '드라이버'); await v.createNote(s.path, 'SPI');",
    );
    await treeRow(page, "펌웨어").click({ button: "right" });
    await page.getByRole("menuitem", { name: "내보내기…" }).click();
    const dialog = page.getByRole("dialog", { name: "내보내기" });
    // 트리 숫자처럼 읽을거리만 센다. 폴더 노트는 목록에서 밝힌다
    await expect(dialog.locator(".export-scope-count")).toHaveText("노트 2개");
    await dialog.getByRole("button", { name: "포함된 노트 보기" }).click();
    await expect(dialog.locator(".export-note-list li")).toHaveText(["펌웨어폴더 노트", "I2C", "드라이버", "SPI"]);
    await dialog.getByLabel("하위 폴더 포함").uncheck();
    await expect(dialog.locator(".export-scope-count")).toHaveText("노트 1개");
    await dialog.getByLabel("하위 폴더 포함").check();
    await dialog.getByRole("radio", { name: /PDF/ }).check();
    await expect(dialog.getByText("여백")).toBeVisible();
    await dialog.getByLabel("첫 장에 목차 넣기(쪽 번호)").check();
    await dialog.getByRole("button", { name: "내보내기…" }).click();
    await expect(statusBar(page)).toContainText("펌웨어.pdf 파일로 내보냈습니다.", { timeout: 20000 });
    const pdf = await readFile(join(exportFolder(vault), "펌웨어.pdf"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    // 목차 장(1쪽) 다음에 폴더 노트(2쪽), 하위 폴더의 SPI(3쪽), I2C(4쪽). 책갈피는 늘 들어간다
    const pages = (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBe(4);
    expect(pdf.toString("latin1")).toContain("/Outlines");
  });

  test("마크다운: 겉모양만 빠지면 알리지 않고, 이미지는 옆 폴더에 복사한다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '캡처 모음');");
    await openNote(page, "캡처 모음");
    await editorBody(page).click();
    await page.keyboard.type("밑줄 칠 글");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await page.keyboard.press("ControlOrMeta+U");
    await page.keyboard.press("End");
    await pasteImage(page, 200, 100);
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });

    await page.keyboard.press("ControlOrMeta+Shift+P");
    await page.keyboard.type("이 노트 내보내기");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "내보내기" });
    await dialog.getByRole("radio", { name: /마크다운/ }).check();
    await expect(dialog.locator(".export-losses")).toHaveText("");
    await dialog.getByRole("button", { name: "내보내기…" }).click();
    await expect(statusBar(page)).toContainText("캡처 모음.md 파일로 내보냈습니다.", { timeout: 15000 });
    await expect(statusBar(page)).not.toContainText("밑줄");

    const markdown = await readFile(join(exportFolder(vault), "캡처 모음.md"), "utf8");
    expect(markdown.startsWith("# 캡처 모음\n\n밑줄 칠 글")).toBe(true);
    expect(markdown).toMatch(/!\[\]\(<캡처 모음\.assets\/img_[0-9a-f]{12}\.png>\)/);
    const assets = await readdir(join(exportFolder(vault), "캡처 모음.assets"));
    expect(assets).toHaveLength(1);
  });
});
