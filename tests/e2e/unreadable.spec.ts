import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { caretKeys, editorBody, expect, seed, statusBar, test, treeRow } from "./app.js";
import type { Page } from "@playwright/test";

/** 이 제목의 노트 파일에 형식 밖 태그를 넣는다(다른 프로그램이나 옛 형식이 쓴 것처럼) */
async function breakNote(root: string, title: string): Promise<void> {
  const folders = [root];
  while (folders.length > 0) {
    const folder = folders.pop() ?? "";
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) folders.push(path);
      else if (entry.name.endsWith(".html") && (await readFile(path, "utf8")).includes(`<h1>${title}</h1>`)) {
        await writeFile(path, (await readFile(path, "utf8")).replace("</h1>", '</h1>\n<p><font color="red">빨간 글</font></p>'));
        return;
      }
    }
  }
  throw new Error(`노트 없음: ${title}`);
}

async function fixOpenNote(page: Page): Promise<void> {
  await page.locator(".unreadable-note-bar").getByRole("button", { name: "읽지 못하는 부분을 빼고 편집" }).click();
  await editorBody(page).click();
  await page.keyboard.press(caretKeys.documentEnd);
  await page.keyboard.insertText(" 고침");
}

test.describe("읽지 못하는 노트", () => {
  test("트리·상태바로 알리고, 여럿이면 목록에서 위치를 보이고 열며, 하나면 바로 연다. AI 에게 맡길 문장을 복사한다", async ({ page, vault }) => {
    await seed(
      page,
      "await v.createCategory('', '펌웨어'); await v.createNote('펌웨어', '옛 노트'); await v.createNote('', '다른 옛 노트'); await v.createNote('', '멀쩡한 노트');",
    );
    const notes = join(vault, "notes");
    await breakNote(notes, "옛 노트");
    await breakNote(notes, "다른 옛 노트");

    // 트리: 노트는 ⚠, 든 폴더는 점
    await expect(treeRow(page, "다른 옛 노트").locator(".tree-problem")).toBeVisible();
    await expect(treeRow(page, "펌웨어").locator(".tree-problem-dot")).toBeVisible();
    await expect(treeRow(page, "멀쩡한 노트").locator(".tree-problem")).toHaveCount(0);

    const indicator = statusBar(page).getByRole("button", { name: "읽지 못하는 노트 2개" });
    await expect(indicator).toBeVisible();
    await page.screenshot({ path: "test-results/unreadable-tree.png" });
    await indicator.click();
    const dialog = page.getByRole("dialog", { name: "읽지 못하는 노트" });
    await expect(dialog.getByText("펌웨어")).toBeVisible();
    await expect(dialog.getByText("맨 위")).toBeVisible();
    // 저장 태그 같은 내부 이름은 사용자에게 보이지 않는다(자세한 이유는 AI 가 check_notes 로 본다)
    await expect(dialog.getByText(/font/)).toHaveCount(0);
    await page.screenshot({ path: "test-results/unreadable-list.png" });

    await dialog.getByRole("button", { name: "AI에게 맡길 문장 복사" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("check_notes");

    await dialog.locator(".trash-entry").filter({ hasText: "다른 옛 노트" }).getByRole("button", { name: "열기" }).click();
    await expect(dialog).toHaveCount(0);
    const bar = page.locator(".unreadable-note-bar");
    await expect(bar).toContainText("읽기 전용으로 열었습니다");
    await page.screenshot({ path: "test-results/unreadable-note.png" });
    await bar.getByRole("button", { name: "AI에게 맡길 문장 복사" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/다른 옛 노트 \(n_[0-9a-f]{12}\)/);

    // 읽지 못하는 부분을 빼고 편집하면 형식에 맞게 저장되어 표시가 빠진다
    await fixOpenNote(page);
    const single = statusBar(page).getByRole("button", { name: "읽지 못하는 노트 1개" });
    await expect(single).toBeVisible({ timeout: 10_000 });
    await expect(treeRow(page, "다른 옛 노트").locator(".tree-problem")).toHaveCount(0);

    // 하나 남으면 목록 없이 그 노트를 바로 연다
    await single.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".note-title, .editor-pane").first()).toBeVisible();
    await expect(bar).toBeVisible();
    await fixOpenNote(page);
    await expect(statusBar(page).getByRole("button", { name: /읽지 못하는 노트/ })).toHaveCount(0, { timeout: 10_000 });
    await expect(treeRow(page, "펌웨어").locator(".tree-problem-dot")).toHaveCount(0);
  });
});
