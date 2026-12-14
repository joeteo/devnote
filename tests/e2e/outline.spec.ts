import { writeFile } from "node:fs/promises";
import { editorBody, expect, noteFile, openNote, readText, seed, statusBar, test } from "./app.js";

test.describe("목차", () => {
  test("제목 1·2·3 이 목차에 들여 쓰여 나오고, 누르면 그 제목으로 옮기며 지금 구간을 진하게 한다", async ({ page }) => {
    await seed(page, "await v.createNote('', '긴 노트');");
    const outline = page.getByRole("navigation", { name: "목차" });
    await expect(page.getByText("노트를 열면 목차가 여기에 나타납니다.")).toBeVisible();

    await openNote(page, "긴 노트");
    await expect(page.getByText("제목을 넣으면 목차가 여기에 나타납니다.")).toBeVisible();
    await editorBody(page).click();
    for (const [mark, title] of [["#", "사전 조건"], ["#", "설치"], ["##", "배포판 고르기"], ["#", "문제 해결"]] as const) {
      await page.keyboard.type(`${mark} ${title}`);
      await page.keyboard.press("Enter");
      for (let i = 0; i < 25; i += 1) {
        await page.keyboard.insertText("본문 줄입니다.");
        await page.keyboard.press("Enter");
      }
    }

    await expect(outline.getByRole("button")).toHaveText(["사전 조건", "설치", "배포판 고르기", "문제 해결"]);
    await expect(outline.getByRole("button", { name: "배포판 고르기" })).toHaveAttribute("data-level", "2");

    await outline.getByRole("button", { name: "문제 해결" }).click();
    await expect(outline.getByRole("button", { name: "문제 해결" })).toHaveAttribute("aria-current", "location");
    await expect(editorBody(page).locator("h2", { hasText: "문제 해결" })).toBeInViewport();

    await outline.getByRole("button", { name: "사전 조건" }).click();
    await expect(outline.getByRole("button", { name: "사전 조건" })).toHaveAttribute("aria-current", "location");
  });

  test("다른 곳에서 노트를 고치면 다시 읽은 제목으로 목차를 바꾼다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '목차바깥');");
    const outline = page.getByRole("navigation", { name: "목차" });
    await openNote(page, "목차바깥");
    await editorBody(page).click();
    await page.keyboard.type("# 옛 제목");
    await page.keyboard.press("Enter");
    await page.keyboard.type("본문");
    await expect(outline.getByRole("button")).toHaveText(["옛 제목"]);
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });

    const path = noteFile(vault, "목차바깥.html");
    await writeFile(path, (await readText(path)).replace("옛 제목", "새 제목"), "utf8");
    await expect(editorBody(page).locator("h2")).toHaveText("새 제목");
    await expect(outline.getByRole("button")).toHaveText(["새 제목"]);
  });
});
