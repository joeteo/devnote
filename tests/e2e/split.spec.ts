import type { Page } from "@playwright/test";
import { expect, openNote, seed, test, treeRow } from "./app.js";

const panes = (page: Page) => page.locator(".editor-pane");
const paneTitle = (page: Page, at: number) => panes(page).nth(at).getByRole("textbox", { name: "노트 제목" });
const paneBody = (page: Page, at: number) => panes(page).nth(at).locator(".note-body .ProseMirror");

/** 맨 위 폴더 노트의 저장된 파일 내용 */
async function savedNote(page: Page, title: string): Promise<string> {
  return page.evaluate(
    `(async () => { const tree = await window.devnote.vault.tree(); const note = tree.children.find((n) => n.title === ${JSON.stringify(title)}); return window.devnote.vault.readNote('', note.fileName); })()`,
  );
}

async function boxOf(page: Page, at: number): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await panes(page).nth(at).boundingBox();
  if (box === null) throw new Error(`칸 ${at} 이 보이지 않는다`);
  return box;
}

test.describe("노트 나란히 열기", () => {
  test("우측 분할로 열기는 반대쪽 칸에 열고, 툴바 하나가 마지막으로 누른 칸에 적용되며 두 칸 모두 저장된다", async ({ page }) => {
    await seed(page, "await v.createNote('', '왼쪽'); await v.createNote('', '오른쪽');");
    await openNote(page, "왼쪽");

    // 작업 중인 칸에 열린 노트면 흐리다
    await treeRow(page, "왼쪽").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "우측 분할로 열기" })).toBeDisabled();
    await expect(page.getByRole("menuitem", { name: "하단 분할로 열기" })).toBeDisabled();
    await page.keyboard.press("Escape");

    await treeRow(page, "오른쪽").click({ button: "right" });
    await page.getByRole("menuitem", { name: "우측 분할로 열기" }).click();
    await expect(panes(page)).toHaveCount(2);
    await expect(paneTitle(page, 0)).toHaveValue("왼쪽");
    await expect(paneTitle(page, 1)).toHaveValue("오른쪽");
    const [left, right] = [await boxOf(page, 0), await boxOf(page, 1)];
    expect(right.x).toBeGreaterThanOrEqual(left.x + left.width - 1);
    expect(Math.abs(right.y - left.y)).toBeLessThan(2);
    await expect(panes(page).nth(1)).toHaveClass(/active/);
    await expect(page.locator(".editor-toolbar")).toHaveCount(1);

    // 왼쪽 칸에 쓰고 툴바로 굵게: 왼쪽에만
    await paneBody(page, 0).click();
    await expect(panes(page).nth(0)).toHaveClass(/active/);
    await page.keyboard.type("왼쪽 글");
    await page.keyboard.press("ControlOrMeta+a");
    await page.locator(".editor-toolbar").getByRole("button", { name: "굵게" }).click();
    await expect(paneBody(page, 0).locator("strong")).toHaveText("왼쪽 글");

    // 오른쪽 칸을 누르면 툴바가 그 칸에 적용된다
    await paneBody(page, 1).click();
    await expect(panes(page).nth(1)).toHaveClass(/active/);
    await page.keyboard.type("오른쪽 글");
    await page.keyboard.press("ControlOrMeta+a");
    await page.locator(".editor-toolbar").getByRole("button", { name: "기울임" }).click();
    await expect(paneBody(page, 1).locator("em")).toHaveText("오른쪽 글");
    await expect(paneBody(page, 1).locator("strong")).toHaveCount(0);
    await expect(paneBody(page, 0).locator("em")).toHaveCount(0);

    await expect.poll(() => savedNote(page, "왼쪽"), { timeout: 20_000 }).toContain("<strong>왼쪽 글</strong>");
    await expect.poll(() => savedNote(page, "오른쪽"), { timeout: 20_000 }).toContain("<em>오른쪽 글</em>");
  });

  test("노트 둘을 고르면 고른 차례로 나란히 열고, 폴더가 섞이거나 셋이면 메뉴가 없다", async ({ page }) => {
    await seed(page, "await v.createCategory('', '폴더'); await v.createNote('', '가'); await v.createNote('', '나'); await v.createNote('', '다');");
    const splitItems = page.getByRole("menuitem", { name: /분할로 열기/ });

    // 나 → 가 차례로 고르면 나가 위
    await treeRow(page, "나").click();
    await treeRow(page, "가").click({ modifiers: ["ControlOrMeta"] });
    await treeRow(page, "가").click({ button: "right" });
    await expect(splitItems).toHaveText(["좌우 분할로 열기", "상하 분할로 열기"]);
    await page.getByRole("menuitem", { name: "상하 분할로 열기" }).click();
    await expect(paneTitle(page, 0)).toHaveValue("나");
    await expect(paneTitle(page, 1)).toHaveValue("가");
    const [top, bottom] = [await boxOf(page, 0), await boxOf(page, 1)];
    expect(bottom.y).toBeGreaterThanOrEqual(top.y + top.height - 1);
    expect(Math.abs(bottom.x - top.x)).toBeLessThan(2);

    // 나뉜 상태에서 다시 고르면 두 칸과 방향을 모두 바꾼다. Shift 범위도 마지막으로 누른 것이 나중이다
    await treeRow(page, "다").click();
    await treeRow(page, "나").click({ modifiers: ["Shift"] });
    await treeRow(page, "나").click({ button: "right" });
    await page.getByRole("menuitem", { name: "좌우 분할로 열기" }).click();
    await expect(paneTitle(page, 0)).toHaveValue("다");
    await expect(paneTitle(page, 1)).toHaveValue("나");
    expect((await boxOf(page, 1)).x).toBeGreaterThan((await boxOf(page, 0)).x);

    // 셋을 고르면 없다
    await treeRow(page, "가").click({ modifiers: ["ControlOrMeta"] });
    await treeRow(page, "가").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /^복사|노트 3개 복사/ })).toBeVisible();
    await expect(splitItems).toHaveCount(0);
    await page.keyboard.press("Escape");

    // 폴더가 섞이면 없다
    await treeRow(page, "가").click();
    await treeRow(page, "폴더").click({ modifiers: ["ControlOrMeta"] });
    await treeRow(page, "가").click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /휴지통/ })).toBeVisible();
    await expect(splitItems).toHaveCount(0);
  });

  test("트리에서 연 노트는 작업 중인 칸에 열고, 반대쪽 노트면 그 칸으로 옮겨 가며, 목차가 작업 중인 칸을 따른다", async ({ page }) => {
    await seed(page, "await v.createNote('', '첫째'); await v.createNote('', '둘째'); await v.createNote('', '셋째');");
    const outline = page.getByRole("navigation", { name: "목차" });
    await openNote(page, "첫째");
    await paneBody(page, 0).click();
    await page.keyboard.type("# 첫째 제목");
    await treeRow(page, "둘째").click({ button: "right" });
    await page.getByRole("menuitem", { name: "우측 분할로 열기" }).click();
    await paneBody(page, 1).click();
    await page.keyboard.type("# 둘째 제목");
    await expect(outline.getByRole("button")).toHaveText(["둘째 제목"]);

    // 반대쪽 칸의 노트를 트리에서 누르면 그 칸이 작업 중인 칸이 될 뿐 같은 노트를 두 번 열지 않는다
    await treeRow(page, "첫째").click();
    await expect(panes(page)).toHaveCount(2);
    await expect(panes(page).nth(0)).toHaveClass(/active/);
    await expect(paneTitle(page, 1)).toHaveValue("둘째");
    await expect(outline.getByRole("button")).toHaveText(["첫째 제목"]);

    // 다른 노트는 작업 중인 칸(왼쪽)에 연다
    await treeRow(page, "셋째").click();
    await expect(paneTitle(page, 0)).toHaveValue("셋째");
    await expect(paneTitle(page, 1)).toHaveValue("둘째");

    // 명령 팔레트로 방향을 바꾼다
    await page.keyboard.press("ControlOrMeta+Shift+P");
    await page.keyboard.type("분할 방향 바꾸기");
    await page.keyboard.press("Enter");
    await expect(page.locator(".editor-panes")).toHaveAttribute("data-split", "below");

    // 칸의 닫기 단추로 그 칸을 닫으면 남은 노트로 한 화면이 된다
    await panes(page).nth(0).getByRole("button", { name: "이 노트 닫기" }).click();
    await expect(panes(page)).toHaveCount(1);
    await expect(paneTitle(page, 0)).toHaveValue("둘째");
    await expect(page.getByRole("button", { name: "이 노트 닫기" })).toHaveCount(0);
    await expect(outline.getByRole("button")).toHaveText(["둘째 제목"]);
  });

  test("분할 버튼은 빈 칸을 만들어 초점을 주고, 다시 누르면 닫으며, 다른 방향 버튼은 방향만 바꾼다", async ({ page }) => {
    await seed(page, "await v.createNote('', '첫째'); await v.createNote('', '둘째'); await v.createNote('', '셋째');");
    const splitRight = page.getByRole("button", { name: "좌우 분할" });
    const splitDown = page.getByRole("button", { name: "상하 분할" });
    await openNote(page, "첫째");
    await expect(splitRight).toHaveAttribute("aria-pressed", "false");

    // 빈 칸이 오른쪽에 생기고 초점을 받는다. 빈 칸에는 서식 툴바가 없다
    await splitRight.click();
    await expect(panes(page)).toHaveCount(2);
    await expect(splitRight).toHaveAttribute("aria-pressed", "true");
    await expect(panes(page).nth(1)).toHaveClass(/empty-pane/);
    await expect(panes(page).nth(1)).toHaveClass(/active/);
    await expect(panes(page).nth(1)).toBeFocused();
    await expect(page.locator(".editor-toolbar")).toHaveCount(0);
    expect((await boxOf(page, 1)).x).toBeGreaterThan((await boxOf(page, 0)).x);

    // 트리에서 고른 노트는 작업 중인 칸에 열린다
    await treeRow(page, "둘째").click();
    await expect(paneTitle(page, 0)).toHaveValue("첫째");
    await expect(paneTitle(page, 1)).toHaveValue("둘째");
    await expect(page.locator(".editor-toolbar")).toHaveCount(1);
    await paneBody(page, 0).click();
    await treeRow(page, "셋째").click();
    await expect(paneTitle(page, 0)).toHaveValue("셋째");
    await expect(paneTitle(page, 1)).toHaveValue("둘째");

    // 다른 방향 버튼은 방향만 바꾼다
    await splitDown.click();
    await expect(page.locator(".editor-panes")).toHaveAttribute("data-split", "below");
    await expect(panes(page)).toHaveCount(2);
    await expect(splitRight).toHaveAttribute("aria-pressed", "false");
    await expect(splitDown).toHaveAttribute("aria-pressed", "true");

    // 같은 방향을 다시 누르면 작업 중인 칸만 남는다
    await splitDown.click();
    await expect(panes(page)).toHaveCount(1);
    await expect(paneTitle(page, 0)).toHaveValue("셋째");

    // 빈 칸의 닫기 단추로 닫으면 노트 칸이 남는다
    await splitDown.click();
    await expect(panes(page).nth(1)).toHaveClass(/empty-pane/);
    await panes(page).nth(1).getByRole("button", { name: "이 칸 닫기" }).click();
    await expect(panes(page)).toHaveCount(1);
    await expect(paneTitle(page, 0)).toHaveValue("셋째");
  });

  test("나뉜 칸의 노트를 휴지통으로 보내면 남은 노트로 한 화면이 된다", async ({ page }) => {
    await seed(page, "await v.createNote('', '남길 노트'); await v.createNote('', '지울 노트');");
    await openNote(page, "남길 노트");
    await treeRow(page, "지울 노트").click({ button: "right" });
    await page.getByRole("menuitem", { name: "하단 분할로 열기" }).click();
    await expect(panes(page)).toHaveCount(2);

    await treeRow(page, "지울 노트").click();
    await page.locator(".tree").press("Delete");
    await expect(treeRow(page, "지울 노트")).toHaveCount(0);
    await expect(panes(page)).toHaveCount(1);
    await expect(paneTitle(page, 0)).toHaveValue("남길 노트");
  });
});
