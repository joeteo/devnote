import { editorBody, expect, noteFile, openNote, readText, seed, test } from "./app.js";

test.describe("접기 글", () => {
  /** 접힌 접기 글 하나가 든 노트 */
  const seedFolded = (title: string): string =>
    `const r = await v.createNote('', '${title}'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id="' + n.id + '"><h1>${title}</h1><p>위</p><details><summary>빌드 로그</summary><p>링커 경고 숨은말</p></details><p>아래</p></article>');`;

  test("/ 메뉴로 펼친 채 넣고, 제목 줄 Enter 로 내용에 쓰면 details 로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '접기');");
    await openNote(page, "접기");
    await editorBody(page).click();
    await page.keyboard.type("/접기");
    await page.keyboard.press("Enter");
    await page.keyboard.type("빌드 로그");
    await page.keyboard.press("Enter");
    await page.keyboard.type("make all");

    const details = editorBody(page).locator(".details");
    await expect(details.locator(".details-summary")).toHaveText("빌드 로그");
    await expect(details.locator(".details-content")).toBeVisible();
    await expect(details.locator(".details-content p")).toHaveText(["make all"]);
    await expect.poll(() => readText(noteFile(vault, "접기.html")), { timeout: 6000 }).toMatch(/<details>\s*<summary>빌드 로그<\/summary>\s*<p>make all<\/p>\s*<\/details>/);
  });

  test("열면 접혀 있고 ▸ 로 펼치고 접는다. 접을 때 안에 있던 커서는 제목 줄로 나온다", async ({ page }) => {
    await seed(page, seedFolded("펼치기"));
    await openNote(page, "펼치기");
    const details = editorBody(page).locator(".details");
    await expect(details.locator(".details-content")).toBeHidden();
    await details.getByRole("button", { name: "펼치기" }).click();
    await expect(details.locator(".details-content")).toBeVisible();
    await details.locator(".details-content p").click();
    await details.getByRole("button", { name: "접기" }).click();
    await expect(details.locator(".details-content")).toBeHidden();
    await page.keyboard.type("!");
    await expect(details.locator(".details-summary")).toHaveText("빌드 로그!");
  });

  test("펼친 접기 글은 다른 노트에 갔다 와도 펼쳐 있고 파일은 그대로다", async ({ page, vault }) => {
    await seed(page, seedFolded("기억"));
    await seed(page, "await v.createNote('', '다른 노트');");
    await openNote(page, "기억");
    const saved = await readText(noteFile(vault, "기억.html"));
    await editorBody(page).locator(".details").getByRole("button", { name: "펼치기" }).click();
    await openNote(page, "다른 노트");
    await openNote(page, "기억");
    await expect(editorBody(page).locator(".details-content")).toBeVisible();
    expect(await readText(noteFile(vault, "기억.html"))).toBe(saved);
  });

  test("노트 안 찾기로 접힌 곳의 낱말을 찾으면 펼친다", async ({ page }) => {
    await seed(page, seedFolded("찾아 펼치기"));
    await openNote(page, "찾아 펼치기");
    const content = editorBody(page).locator(".details-content");
    await expect(content).toBeHidden();
    await editorBody(page).locator("p").first().click();
    await page.keyboard.press("ControlOrMeta+f");
    await page.getByRole("textbox", { name: "이 노트에서 찾을 말" }).fill("숨은말");
    await expect(content).toBeVisible();
    await expect(content.locator(".find-match.current")).toHaveText("숨은말");
  });

  test("빈 제목 줄 맨 앞 Backspace 는 접기만 풀고 내용을 남긴다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '풀기');");
    await openNote(page, "풀기");
    await editorBody(page).click();
    await page.keyboard.type("/접기");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("남길 내용");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Backspace");
    await expect(editorBody(page).locator(".details")).toHaveCount(0);
    await expect(editorBody(page)).toContainText("남길 내용");
    await expect.poll(() => readText(noteFile(vault, "풀기.html")), { timeout: 6000 }).toContain("<p>남길 내용</p>");
  });
});
