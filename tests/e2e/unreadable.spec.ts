import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { editorBody, expect, seed, statusBar, test } from "./app.js";

test.describe("읽지 못하는 노트", () => {
  test("밖에서 형식 밖으로 고친 노트를 상태바에 세고, 목록에서 위치를 보이고 열며, AI 에게 맡길 문장을 복사한다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '옛 노트'); await v.createNote('', '멀쩡한 노트');");
    const notes = join(vault, "notes");
    let file = "";
    for (const name of (await readdir(notes)).filter((entry) => entry.endsWith(".html"))) {
      if ((await readFile(join(notes, name), "utf8")).includes("<h1>옛 노트</h1>")) file = join(notes, name);
    }
    // 다른 프로그램(또는 옛 형식)이 쓴 태그
    await writeFile(file, (await readFile(file, "utf8")).replace("</h1>", '</h1>\n<p><font color="red">빨간 글</font></p>'));

    const indicator = statusBar(page).getByRole("button", { name: "읽지 못하는 노트 1개" });
    await expect(indicator).toBeVisible();
    await indicator.click();
    const dialog = page.getByRole("dialog", { name: "읽지 못하는 노트" });
    await expect(dialog.getByText("옛 노트")).toBeVisible();
    await expect(dialog.getByText("맨 위")).toBeVisible();
    // 저장 태그 같은 내부 이름은 사용자에게 보이지 않는다(자세한 이유는 AI 가 check_notes 로 본다)
    await expect(dialog.getByText(/font/)).toHaveCount(0);
    await expect(dialog.getByText("멀쩡한 노트")).toHaveCount(0);
    await page.screenshot({ path: "test-results/unreadable-list.png" });

    await dialog.getByRole("button", { name: "AI에게 맡길 문장 복사" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("check_notes");

    await dialog.getByRole("button", { name: "열기" }).click();
    await expect(dialog).toHaveCount(0);
    const bar = page.locator(".unreadable-note-bar");
    await expect(bar).toContainText("읽기 전용으로 열었습니다");
    await page.screenshot({ path: "test-results/unreadable-note.png" });
    await bar.getByRole("button", { name: "AI에게 맡길 문장 복사" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/옛 노트 \(n_[0-9a-f]{12}\)/);

    // 읽지 못하는 부분을 빼고 편집하면 형식에 맞게 저장되어 수에서 빠진다
    await bar.getByRole("button", { name: "읽지 못하는 부분을 빼고 편집" }).click();
    await editorBody(page).click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(" 고침");
    await expect(indicator).toHaveCount(0, { timeout: 10_000 });
  });
});
