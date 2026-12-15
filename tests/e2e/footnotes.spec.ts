import { editorBody, expect, noteFile, openNote, readText, seed, test, typeAtEnd } from "./app.js";

test.describe("각주", () => {
  test("Ctrl+Alt+F 로 넣고 그 자리에서 쓰면 문서 끝 목록으로 저장된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '각주');");
    await openNote(page, "각주");
    await typeAtEnd(page, "클럭 스트레칭을 지원하지 않는 슬레이브가 있다");
    await page.keyboard.press("ControlOrMeta+Alt+f");
    const input = page.getByRole("textbox", { name: "각주 내용" });
    await input.fill("TW8819 데이터시트 9.3절");
    await input.press("Enter");
    // 각주 칸이 닫히고 본문으로 돌아온 뒤에 이어 친다
    await expect(input).toHaveCount(0);
    await expect(editorBody(page)).toBeFocused();
    await page.keyboard.type(".");

    await expect(page.getByRole("region", { name: "각주" })).toContainText("TW8819 데이터시트 9.3절");
    await expect.poll(() => readText(noteFile(vault, "각주.html")), { timeout: 6000 }).toContain(
      '<p>클럭 스트레칭을 지원하지 않는 슬레이브가 있다<sup data-fn="1">1</sup>.</p>',
    );
    expect(await readText(noteFile(vault, "각주.html"))).toMatch(
      /<section data-footnotes(="")?>\s*<ol>\s*<li id="fn-1">TW8819 데이터시트 9\.3절<\/li>/,
    );
  });

  test("앞에 끼운 각주가 1번이 되고, 비워 두고 닫으면 지워진다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '순서');");
    await openNote(page, "순서");
    await typeAtEnd(page, "앞 문장. 뒤 문장.");
    await page.keyboard.press("ControlOrMeta+Alt+f");
    await page.getByRole("textbox", { name: "각주 내용" }).fill("뒤 각주");
    await page.keyboard.press("Enter");

    await page.keyboard.press("Home");
    for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowRight");
    await page.locator(".editor-toolbar").getByRole("button", { name: "각주" }).click();
    await page.getByRole("textbox", { name: "각주 내용" }).fill("앞 각주");
    await page.keyboard.press("Enter");

    await expect(page.getByRole("region", { name: "각주" }).locator("li")).toHaveText(["앞 각주", "뒤 각주"]);
    await expect.poll(() => readText(noteFile(vault, "순서.html")), { timeout: 6000 }).toMatch(/<li id="fn-1">앞 각주<\/li>\s*<li id="fn-2">뒤 각주<\/li>/);

    await page.keyboard.press("End");
    await page.keyboard.press("ControlOrMeta+Alt+f");
    await page.keyboard.press("Enter");
    await expect(editorBody(page).locator(".footnote-ref")).toHaveCount(2);
  });

  test("목록이나 참조를 누르면 고칠 수 있고, 각주 삭제로 지운다", async ({ page }) => {
    await seed(page, "await v.createNote('', '고치기');");
    await openNote(page, "고치기");
    await typeAtEnd(page, "문장");
    await page.keyboard.press("ControlOrMeta+Alt+f");
    await page.getByRole("textbox", { name: "각주 내용" }).fill("처음");
    await page.keyboard.press("Enter");

    await page.getByRole("region", { name: "각주" }).getByRole("button", { name: "처음" }).click();
    await page.getByRole("textbox", { name: "각주 내용" }).fill("고친 내용");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "각주" })).toContainText("고친 내용");

    await editorBody(page).locator(".footnote-ref").click();
    await page.getByRole("dialog", { name: "각주" }).getByRole("button", { name: "각주 삭제" }).click();
    await expect(editorBody(page).locator(".footnote-ref")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "각주" })).toHaveCount(0);
  });

  test("입력칸은 한 줄로 열리고 내용만큼 길어진다. 세 줄이 넘어도 스크롤이 생기지 않는다", async ({ page }) => {
    await seed(page, "await v.createNote('', '긴 각주');");
    await openNote(page, "긴 각주");
    await editorBody(page).click();
    await page.keyboard.press("ControlOrMeta+Alt+f");
    const input = page.getByRole("textbox", { name: "각주 내용" });
    const lines = (): Promise<number> =>
      input.evaluate((element) => {
        const style = getComputedStyle(element);
        return Math.round((element.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom)) / Number.parseFloat(style.lineHeight));
      });
    expect(await lines()).toBe(1);
    await input.fill("한 줄");
    expect(await lines()).toBe(1);
    await input.fill("데이터시트의 전원 순서 표를 봅니다. ".repeat(6));
    await expect.poll(lines).toBeGreaterThan(3);
    expect(await input.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(true);
    await input.fill("짧게");
    await expect.poll(lines).toBe(1);
  });
});
