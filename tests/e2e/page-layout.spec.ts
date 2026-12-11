import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { editorBody, expect, exportFolder, noteFile, openNote, readText, seed, statusBar, test, treeRow } from "./app.js";

test.describe("가로 페이지 노트와 페이지 나누기", () => {
  test("트리 우클릭으로 가로 페이지로 바꾸면 본문이 넓어지고 파일에 남는다. 다시 세로로 돌린다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '블록도');");
    await openNote(page, "블록도");
    const scroll = page.locator(".editor-scroll");
    await expect(page.locator(".note-sheet")).toHaveCSS("max-width", "720px");

    await treeRow(page, "블록도").click({ button: "right" });
    await page.getByRole("menuitem", { name: "가로 페이지로" }).click();
    await expect(scroll).toHaveAttribute("data-page", "landscape");
    await expect(page.locator(".note-sheet")).toHaveCSS("max-width", "1080px");
    await expect.poll(() => readText(noteFile(vault, "블록도.html"))).toContain('data-page="landscape"');

    // 트리도 바뀐 방향을 안다
    await treeRow(page, "블록도").click({ button: "right" });
    await page.getByRole("menuitem", { name: "세로 페이지로" }).click();
    await expect(scroll).not.toHaveAttribute("data-page", "landscape");
    await expect.poll(() => readText(noteFile(vault, "블록도.html"))).not.toContain("data-page");
  });

  test("닫힌 노트도 트리에서 방향을 바꾼다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '열린 노트'); await v.createNote('', '닫힌 노트');");
    await openNote(page, "열린 노트");
    await treeRow(page, "닫힌 노트").click({ button: "right" });
    await page.getByRole("menuitem", { name: "가로 페이지로" }).click();
    await expect.poll(() => readText(noteFile(vault, "닫힌-노트.html"))).toContain('data-page="landscape"');
    // 트리는 저장 뒤 다시 읽는다. 메뉴를 다시 열어 바뀐 방향을 기다린다
    await expect(async () => {
      await page.keyboard.press("Escape");
      await treeRow(page, "닫힌 노트").click({ button: "right" });
      await expect(page.getByRole("menuitem", { name: "세로 페이지로" })).toBeVisible({ timeout: 500 });
    }).toPass();
  });

  test("Ctrl+Enter 는 페이지 나누기를 넣고, PDF 에서 가로 페이지 두 장이 된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '슬라이드');");
    await openNote(page, "슬라이드");
    await editorBody(page).click();
    await page.keyboard.insertText("첫 장");
    await page.keyboard.press("ControlOrMeta+Enter");
    await page.keyboard.insertText("둘째 장");
    await expect(editorBody(page).locator(".page-break")).toHaveText("페이지 나누기");
    await expect.poll(() => readText(noteFile(vault, "슬라이드.html"))).toMatch(/<p>첫 장<\/p>\s*<div data-page-break=""><\/div>\s*<p>둘째 장<\/p>/);
    // 목록 안에서는 줄바꿈 그대로
    await page.keyboard.press("Enter");
    await page.keyboard.type("- ");
    await page.keyboard.insertText("항목");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(editorBody(page).locator(".page-break")).toHaveCount(1);
    await expect(editorBody(page).locator("li br:not(.ProseMirror-trailingBreak)")).toHaveCount(1);

    await treeRow(page, "슬라이드").click({ button: "right" });
    await page.getByRole("menuitem", { name: "가로 페이지로" }).click();
    await expect(page.locator(".editor-scroll")).toHaveAttribute("data-page", "landscape");
    await treeRow(page, "슬라이드").click({ button: "right" });
    await page.getByRole("menuitem", { name: "내보내기…" }).click();
    const dialog = page.getByRole("dialog", { name: "내보내기" });
    await dialog.getByRole("radio", { name: /PDF/ }).check();
    await dialog.getByRole("button", { name: "내보내기…" }).click();
    await expect(statusBar(page)).toContainText("슬라이드.pdf 파일로 내보냈습니다.", { timeout: 20000 });
    const pdf = (await readFile(join(exportFolder(vault), "슬라이드.pdf"))).toString("latin1");
    expect((pdf.match(/\/Type \/Page\b/g) ?? []).length).toBe(2);
    // A4 가로: 폭 842pt, 높이 595pt
    const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((match) => [Math.round(Number(match[1])), Math.round(Number(match[2]))]);
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) expect(box).toEqual([842, 595]);
  });
});
