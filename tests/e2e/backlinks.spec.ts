import { editorBody, expect, noteFile, openNote, readText, seed, test, treeRow } from "./app.js";

test.describe("백링크", () => {
  test("다른 노트가 링크하면 노트 끝에 보이고, 누르면 그 노트를 연다. 파일에는 저장하지 않는다", async ({ page, vault }) => {
    await seed(
      page,
      `await v.createCategory('', '개발환경');
       const target = (await v.createNote('', 'WSL2 GPU 가속')).result.note;
       const from = (await v.createNote('개발환경', 'Docker 설치')).result.note;
       const html = await v.readNote('개발환경', from.fileName);
       await v.saveNote('개발환경', from.fileName, html.replace('</h1>', '</h1><p><a href="note://' + target.id + '">GPU</a> 참고</p>'));`,
    );
    await openNote(page, "WSL2 GPU 가속");
    const backlinks = page.getByRole("region", { name: "이 노트를 참조하는 노트" });
    await expect(backlinks).toContainText("이 노트를 참조하는 노트 1");
    await expect(backlinks.getByRole("button")).toHaveText(/Docker 설치\s*개발환경/);
    const { readFile } = await import("node:fs/promises");
    expect(await readFile(vault + "/notes/WSL2-GPU-가속.html", "utf8")).not.toContain("Docker");

    await backlinks.getByRole("button").click();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("Docker 설치");
    await expect(treeRow(page, "Docker 설치")).toHaveClass(/selected/);
  });

  test("링크가 없으면 보이지 않고, 링크를 넣고 저장하면 생긴다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '대상'); await v.createNote('', '쓰는 노트');");
    await openNote(page, "대상");
    await expect(page.getByRole("region", { name: "이 노트를 참조하는 노트" })).toHaveCount(0);
    await openNote(page, "쓰는 노트");
    await editorBody(page).click();
    await page.keyboard.type("[[대상");
    await page.keyboard.press("Enter");
    // 자동 저장으로 링크가 파일에 들어간 뒤에 대상 노트를 연다
    await expect.poll(() => readText(noteFile(vault, "쓰는-노트.html")), { timeout: 6000 }).toContain("note://");
    await openNote(page, "대상");
    await expect(page.getByRole("region", { name: "이 노트를 참조하는 노트" })).toContainText("쓰는 노트");
  });
});
