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
  expect(1).toBe(1);
});
