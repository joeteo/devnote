import type { Locator, Page } from "@playwright/test";
import { clicksPassAgain, dragRow, editorBody, expect, openNote, seed, statusBar, test, treeRow } from "./app.js";

function favorites(page: Page): Locator {
  return page.getByRole("list", { name: "즐겨찾기 노트" });
}

function favoriteRow(page: Page, title: string): Locator {
  return favorites(page).getByRole("button", { name: title, exact: true });
}

async function treeMenu(page: Page, title: string, item: string): Promise<void> {
  await treeRow(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: item }).click();
}

async function reloadApp(page: Page): Promise<void> {
  await page.evaluate("location.reload()");
  await page.locator(".tree-panel").waitFor();
}

/** 줄을 다른 줄 위쪽 가장자리로 끌어 놓는다. dnd-kit 는 5px 이상 움직여야 끌기를 시작한다 */
async function dragFavorite(page: Page, from: string, to: string): Promise<void> {
  const source = await favoriteRow(page, from).boundingBox();
  const target = await favoriteRow(page, to).boundingBox();
  if (source === null || target === null) throw new Error(`줄을 찾지 못했다: ${from} → ${to}`);
  await page.mouse.move(source.x + 40, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + 40, source.y + source.height / 2 + 10, { steps: 4 });
  await page.mouse.move(target.x + 40, target.y + 4, { steps: 12 });
  await expect(favoriteRow(page, to)).toHaveClass(/drop-before/);
  await page.mouse.up();
  await clicksPassAgain(page);
}

test.describe("즐겨찾기", () => {
  test("없으면 칸이 없고, 트리 우클릭으로 넣으면 칸에서 열고, 해제하면 칸이 사라진다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '펌웨어'); await v.createNote('펌웨어', 'SPI 정리'); await v.createNote('', '메모');");
    await expect(page.locator(".favorites")).toHaveCount(0);

    await treeMenu(page, "메모", "즐겨찾기 추가");
    await expect(favoriteRow(page, "메모")).toBeVisible();
    await favoriteRow(page, "메모").click();
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toHaveValue("메모");
    await expect(favoriteRow(page, "메모")).toHaveAttribute("aria-current", "page");

    // 즐겨찾기한 노트는 제목 오른쪽에 별이 있고, 누르면 해제한다
    const mark = page.locator(".note-title-row").getByRole("button", { name: "즐겨찾기 해제" });
    await mark.click();
    await expect(page.locator(".favorites")).toHaveCount(0);
    await expect(mark).toHaveCount(0);
  });

  test("이름 바꾸기·옮기기를 따라가고, 휴지통에 넣으면 숨었다가 되살리면 다시 보인다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '보관'); await v.createNote('', '원래 이름');");
    await treeMenu(page, "원래 이름", "즐겨찾기 추가");

    await treeRow(page, "원래 이름").click();
    await page.keyboard.press("F2");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("바뀐 이름");
    await page.keyboard.press("Enter");
    await expect(favoriteRow(page, "바뀐 이름")).toBeVisible();

    await dragRow(page, "바뀐 이름", "보관");
    await expect(favoriteRow(page, "바뀐 이름")).toHaveAttribute("title", "보관 / 바뀐 이름");

    if ((await treeRow(page, "보관").getAttribute("aria-expanded")) !== "true") await treeRow(page, "보관").click();
    await treeRow(page, "바뀐 이름").click();
    await page.keyboard.press("Delete");
    await expect(page.locator(".favorites")).toHaveCount(0);
    await statusBar(page).getByRole("button", { name: "되돌리기" }).click();
    await expect(favoriteRow(page, "바뀐 이름")).toBeVisible();
  });

  test("여러 노트를 한 번에 넣고, 끌어서 순서를 바꾸면 다시 켜도 남는다", async ({ page }) => {
    await seed(page, "for (const t of ['가', '나', '다']) await v.createNote('', t);");
    await treeRow(page, "가").click();
    await treeRow(page, "다").click({ modifiers: ["Shift"] });
    await treeMenu(page, "다", "즐겨찾기 추가");
    const rows = favorites(page).getByRole("button");
    await expect(rows).toHaveText(["가", "나", "다"]);

    await dragFavorite(page, "다", "가");
    await expect(rows).toHaveText(["다", "가", "나"]);
    await reloadApp(page);
    await expect(rows).toHaveText(["다", "가", "나"]);

    // 모두 즐겨찾기면 한꺼번에 해제
    await treeRow(page, "가").click();
    await treeRow(page, "나").click({ modifiers: ["ControlOrMeta"] });
    await treeMenu(page, "나", "즐겨찾기 해제");
    await expect(rows).toHaveText(["다"]);
  });

  test("즐겨찾기 칸에서도 Ctrl·Shift 로 여러 개를 골라 함께 끌어 옮기고 한꺼번에 해제한다", async ({ page }) => {
    await seed(page, "for (const t of ['가', '나', '다', '라']) await v.createNote('', t);");
    await treeRow(page, "가").click();
    await treeRow(page, "라").click({ modifiers: ["Shift"] });
    await treeMenu(page, "라", "즐겨찾기 추가");
    const rows = favorites(page).getByRole("button");
    await expect(rows).toHaveText(["가", "나", "다", "라"]);

    await favoriteRow(page, "다").click();
    await favoriteRow(page, "라").click({ modifiers: ["Shift"] });
    await expect(favoriteRow(page, "라")).toHaveAttribute("aria-pressed", "true");
    await dragFavorite(page, "라", "가");
    await expect(rows).toHaveText(["다", "라", "가", "나"]);

    // 끌기를 놓은 뒤 잠깐(dnd-kit 50ms) 클릭을 삼킨다. 고르기가 "가" 하나로 바뀔 때까지 누른다
    await expect(async () => {
      await favoriteRow(page, "가").click();
      await expect(favoriteRow(page, "라")).toHaveAttribute("aria-pressed", "false", { timeout: 200 });
    }).toPass();
    await favoriteRow(page, "다").click({ modifiers: ["ControlOrMeta"] });
    await favoriteRow(page, "다").click({ button: "right" });
    await page.getByRole("menuitem", { name: "즐겨찾기 2개 해제" }).click();
    await expect(rows).toHaveText(["라", "나"]);
  });

  test("명령 팔레트로 열린 노트를 넣고 빼며, 줄 우클릭 '트리에서 보기' 는 트리에서 그 노트를 고른다", async ({ page }) => {
    await seed(page, "const f = await v.createCategory('', '하드웨어'); await v.createNote(f.path, '보드');");
    await treeRow(page, "하드웨어").click();
    await openNote(page, "보드");
    await editorBody(page).click();

    const runCommand = async (name: string): Promise<void> => {
      await page.keyboard.press("ControlOrMeta+Shift+P");
      const palette = page.getByRole("dialog", { name: "명령 팔레트" });
      await page.keyboard.type(name);
      await palette.getByRole("option", { name: new RegExp(name) }).click();
      await expect(palette).toHaveCount(0);
    };
    await runCommand("열린 노트 즐겨찾기 추가");
    await expect(favoriteRow(page, "보드")).toBeVisible();

    await treeRow(page, "하드웨어").click();
    await expect(treeRow(page, "보드")).toHaveCount(0);
    await favoriteRow(page, "보드").click({ button: "right" });
    await page.getByRole("menuitem", { name: "트리에서 보기" }).click();
    await expect(treeRow(page, "보드")).toHaveAttribute("aria-selected", "true");

    await runCommand("열린 노트 즐겨찾기 해제");
    await expect(page.locator(".favorites")).toHaveCount(0);
  });

  test("칸 제목 우클릭 '모두 해제' 로 비우고, 되돌리면 순서대로 돌아온다", async ({ page }) => {
    await seed(page, "for (const t of ['가', '나', '다']) await v.createNote('', t);");
    for (const title of ["다", "가", "나"]) {
      await treeMenu(page, title, "즐겨찾기 추가");
      await expect(favoriteRow(page, title)).toBeVisible();
    }
    await page.locator(".favorites-header").click({ button: "right" });
    await page.getByRole("menuitem", { name: "모두 해제" }).click();
    await expect(page.locator(".favorites")).toHaveCount(0);
    await expect(statusBar(page)).toContainText("즐겨찾기 3개를 해제했습니다");
    await statusBar(page).getByRole("button", { name: "되돌리기" }).click();
    await expect(favorites(page).getByRole("button")).toHaveText(["다", "가", "나"]);
  });

  test("칸 제목을 누르면 접히고, 다시 켜도 접힌 채다", async ({ page }) => {
    await seed(page, "await v.createNote('', '메모');");
    await treeMenu(page, "메모", "즐겨찾기 추가");
    const header = page.locator(".favorites-header");
    await header.click();
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(favorites(page)).toHaveCount(0);
    await reloadApp(page);
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await header.click();
    await expect(favoriteRow(page, "메모")).toBeVisible();
  });
});
