import { expect, openNote, seed, test, typeAtEnd } from "./app.js";

// 눈으로 확인할 화면을 남긴다. SHOTS 환경 변수가 있을 때만 돈다.
test.skip(!process.env["SHOTS"], "SHOTS 가 없으면 건너뛴다");

test("편집기 화면", async ({ page }) => {
  await seed(page, "const c = (await v.createCategory('', '개발환경 구축')).path; await v.createNote(c, 'WSL2 세팅');");
  await page.locator(".tree-row").first().click();
  await openNote(page, "WSL2 세팅");
  await typeAtEnd(page, "사전 조건");
  await page.keyboard.press("Control+Alt+1");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("먼저 wsl --install 을 실행합니다.");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: process.env["SHOTS"] + "/editor.png" });
  await page.getByRole("button", { name: "정렬" }).click();
  await page.screenshot({ path: process.env["SHOTS"] + "/align.png", clip: { x: 260, y: 30, width: 950, height: 200 } });
  await page.keyboard.press("Escape");
  await page.locator(".note-body .ProseMirror").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("> 인용한 문장입니다");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/slash.png", clip: { x: 260, y: 30, width: 950, height: 600 } });
  await page.keyboard.type("코드");
  await page.keyboard.press("Enter");
  await page.keyboard.type("## PowerShell (관리자)");
  await page.keyboard.press("Enter");
  await page.keyboard.type("wsl --install -d Ubuntu-24.04");
  await page.locator(".code-block-language").click();
  await page.getByRole("option", { name: "PowerShell" }).click();
  await page.waitForTimeout(800);
  await page.locator(".code-block").hover();
  await page.screenshot({ path: process.env["SHOTS"] + "/code.png", clip: { x: 260, y: 30, width: 950, height: 700 } });
  await page.keyboard.press("Control+End");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("/콜아웃");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("설치 후 재부팅이 필요합니다. 재부팅 전에는 wsl -l -v 가 빈 목록을 돌려줍니다.");
  for (const kind of ["주의", "경고", "팁"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(kind + " 콜아웃입니다.");
    await page.locator(".callout").last().getByRole("button", { name: "콜아웃 종류" }).click();
    await page.getByRole("option", { name: kind }).click();
  }
  await page.locator(".callout").first().getByRole("button", { name: "콜아웃 종류" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/callout.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/callout-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });

  await page.locator(".callout").last().locator("p").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/표");
  await page.keyboard.press("Enter");
  for (const text of ["명령", "설명", "비고", "wsl -l -v", "설치된 배포판", "", "wsl --shutdown", "모두 끄기", "메모리 회수"]) {
    if (text !== "") await page.keyboard.insertText(text);
    if (text !== "메모리 회수") await page.keyboard.press("Tab");
  }
  const cells = page.locator(".note-body td");
  await cells.nth(2).click({ button: "right" });
  await page.getByRole("menuitemradio", { name: "배경 노랑" }).click();
  await page.locator(".note-body .table-block").hover();
  await cells.nth(4).click({ button: "right" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/table.png" });
  expect(1).toBe(1);
});
