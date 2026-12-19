import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { editorBody, expect, exportFolder, noteFile, openNote, pasteImage, readText, seed, statusBar, test, treeRow } from "./app.js";

/** 트리 우클릭으로 노트의 페이지 구분 표시를 켜거나 끄고 파일에 남을 때까지 기다린다. 페이지 나누기는 켠 노트에서만 넣는다 */
async function setPageView(page: Page, vault: string, title: string, fileName: string, on: boolean): Promise<void> {
  await treeRow(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: on ? "페이지 구분 표시" : "페이지 구분 숨기기" }).click();
  const saved = expect.poll(() => readText(noteFile(vault, fileName)));
  if (on) await saved.toContain('data-page-view="on"');
  else await saved.not.toContain("data-page-view");
}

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
    await setPageView(page, vault, "슬라이드", "슬라이드.html", true);
    await editorBody(page).click();
    await page.keyboard.insertText("첫 장");
    await page.keyboard.press("ControlOrMeta+Enter");
    await page.keyboard.insertText("둘째 장");
    await expect(editorBody(page).locator(".page-break")).toHaveAttribute("title", "페이지 나누기");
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

test.describe("페이지 구분 표시", () => {
  test("노트 우클릭으로 켜면 PDF 쪽이 시작되는 자리에 점선과 쪽 번호가 보이고 노트에 남는다. 여백은 내보내기 창의 값을 따른다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '긴 글'); await v.createNote('', '다른 노트');");
    await openNote(page, "긴 글");
    await editorBody(page).click();
    for (let line = 1; line <= 60; line += 1) {
      await page.keyboard.insertText(`줄 ${line}`);
      await page.keyboard.press("Enter");
    }
    const boundaries = page.locator(".page-boundary");
    await expect(boundaries).toHaveCount(0);

    await treeRow(page, "긴 글").click({ button: "right" });
    await page.getByRole("menuitem", { name: "페이지 구분 표시" }).click();
    // 번호는 선 위에서 끝나는 쪽이다
    await expect(boundaries.first()).toHaveText("1");
    await expect.poll(() => readText(noteFile(vault, "긴-글.html"))).toContain('data-page-view="on"');
    // 다른 노트에는 보이지 않는다
    await openNote(page, "다른 노트");
    await expect(boundaries).toHaveCount(0);
    await openNote(page, "긴 글");
    await expect(boundaries.first()).toHaveText("1");

    const normalTop = await boundaries.first().evaluate((element) => element.getBoundingClientRect().top);

    // 내보내기 창에서 여백을 넓히면 한 쪽에 들어가는 줄이 줄어 경계가 위로 온다
    await treeRow(page, "긴 글").click({ button: "right" });
    await page.getByRole("menuitem", { name: "내보내기…" }).click();
    const exportDialog = page.getByRole("dialog", { name: "내보내기" });
    await exportDialog.getByRole("radio", { name: /PDF/ }).check();
    await expect(exportDialog.getByRole("button", { name: "여백" })).toHaveText("보통");
    await exportDialog.getByRole("button", { name: "여백" }).click();
    await page.getByRole("listbox", { name: "여백" }).getByRole("option", { name: "넓게" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => boundaries.first().evaluate((element) => element.getBoundingClientRect().top)).toBeLessThan(normalTop);

    // 페이지 나누기 뒤는 새 쪽이다
    const count = await boundaries.count();
    await editorBody(page).locator("p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(boundaries).toHaveCount(count + 1);
    const breakBottom = await editorBody(page).locator(".page-break").evaluate((element) => element.getBoundingClientRect().bottom);
    const firstTop = await boundaries.first().evaluate((element) => element.getBoundingClientRect().top);
    expect(firstTop).toBeGreaterThan(breakBottom);
    expect(firstTop - breakBottom).toBeLessThan(40);

    // 명령 팔레트로 끄면 사라지고 노트에서도 빠진다
    await editorBody(page).click();
    await page.keyboard.press("ControlOrMeta+Shift+P");
    await page.keyboard.type("이 노트의 페이지 구분 숨기기");
    await page.keyboard.press("Enter");
    await expect(boundaries).toHaveCount(0);
    await expect.poll(() => readText(noteFile(vault, "긴-글.html"))).not.toContain("data-page-view");
  });
});

test.describe("페이지 나누기 넣기", () => {
  test("페이지 구분 표시가 꺼진 노트에서는 Ctrl+Enter 와 / 메뉴로 넣지 않고, 켜면 넣는다. 다시 꺼도 든 것은 남는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '메모');");
    await openNote(page, "메모");
    await editorBody(page).click();
    await page.keyboard.insertText("첫 줄");
    await page.keyboard.press("ControlOrMeta+Enter");
    await page.keyboard.insertText("이어서");
    await expect(editorBody(page).locator("p").first()).toHaveText("첫 줄이어서");
    await expect(editorBody(page).locator(".page-break")).toHaveCount(0);
    await expect(editorBody(page).locator("p br:not(.ProseMirror-trailingBreak)")).toHaveCount(0);

    const menu = page.getByRole("listbox", { name: "삽입" });
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await expect(menu.getByRole("option", { name: /코드블록/ })).toBeVisible();
    await expect(menu.getByRole("option", { name: /페이지 나누기/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Backspace");

    await setPageView(page, vault, "메모", "메모.html", true);
    await editorBody(page).locator("p").last().click();
    await page.keyboard.type("/");
    await expect(menu.getByRole("option", { name: /페이지 나누기/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(editorBody(page).locator(".page-break")).toHaveCount(1);

    await setPageView(page, vault, "메모", "메모.html", false);
    await expect(editorBody(page).locator(".page-break")).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "메모.html"))).toContain('<div data-page-break=""></div>');
  });

  test("그림을 고른 채 Ctrl+Enter 를 누르면 그림은 그대로 두고 바로 뒤에 페이지 나누기를 넣는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '그림 뒤');");
    await openNote(page, "그림 뒤");
    await setPageView(page, vault, "그림 뒤", "그림-뒤.html", true);
    await editorBody(page).click();
    await page.keyboard.insertText("위");
    await pasteImage(page, 200, 100);
    const figure = editorBody(page).locator("figure[data-img]");
    await figure.locator("img").click();
    await expect(figure).toHaveClass(/ProseMirror-selectednode/);
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(editorBody(page).locator(".page-break")).toHaveCount(1);
    await expect(figure).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "그림-뒤.html")), { timeout: 6000 }).toMatch(/<\/figure>\s*<div data-page-break=""><\/div>/);
  });
});
