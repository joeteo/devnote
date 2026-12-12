import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { editorBody, expect, openNote, seed, statusBar, test } from "./app.js";

const zoomFactor = (app: import("@playwright/test").ElectronApplication): Promise<number> =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.getZoomFactor() ?? 0);

const savedSettings = async (vault: string): Promise<Record<string, unknown>> => JSON.parse(await readFile(join(vault, ".profile", "settings.json"), "utf8")) as Record<string, unknown>;

test.describe("확대/축소", () => {
  test("Ctrl+= · Ctrl+- 는 앱 전체, Ctrl+0 은 100% 로. 바꾼 순간에만 상태바에 배율을 보이고 설정에 남는다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '확대');");
    await openNote(page, "확대");
    await editorBody(page).click();
    await page.keyboard.press("ControlOrMeta+Equal");
    await page.keyboard.press("ControlOrMeta+Equal");
    await expect.poll(() => zoomFactor(app)).toBeCloseTo(1.2, 5);
    await expect(statusBar(page).getByText("화면 120%")).toBeVisible();
    await expect.poll(async () => (await savedSettings(vault))["appZoom"]).toBe(120);
    // 본문에 커서가 있어도 글자가 바뀌지 않는다(아래첨자는 Ctrl+.)
    await expect(editorBody(page).locator("sub")).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+Minus");
    await expect.poll(() => zoomFactor(app)).toBeCloseTo(1.1, 5);
    await page.keyboard.press("ControlOrMeta+Digit0");
    await expect.poll(() => zoomFactor(app)).toBeCloseTo(1, 5);
    await expect(statusBar(page).getByText("화면 100%")).toBeVisible();
    await expect(statusBar(page).getByText("본문 100%")).toBeVisible();
    // 잠깐 보이고 사라진다
    await expect(statusBar(page).getByText("화면 100%")).toBeHidden({ timeout: 6000 });
  });

  test("본문 위 Ctrl+휠은 본문만 키우고 그 배율을 상태바에 잠깐 보인다. Ctrl+0 은 100% 로", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '본문 확대');");
    await openNote(page, "본문 확대");
    await editorBody(page).click();
    await page.keyboard.insertText("글");
    const body = editorBody(page);
    await expect(body).toHaveCSS("font-size", "15px");
    const box = await body.boundingBox();
    if (box === null) throw new Error("본문이 보이지 않습니다");
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect(body).toHaveCSS("font-size", "16.5px");
    expect(await zoomFactor(app)).toBeCloseTo(1, 5);
    await expect.poll(async () => (await savedSettings(vault))["bodyZoom"]).toBe(110);

    await expect(statusBar(page).getByText("본문 110%")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Digit0");
    await expect(body).toHaveCSS("font-size", "15px");
  });

  test("아래첨자는 Ctrl+., 위첨자는 Ctrl+Shift+.", async ({ page }) => {
    await seed(page, "await v.createNote('', '첨자');");
    await openNote(page, "첨자");
    await editorBody(page).click();
    await page.keyboard.press("ControlOrMeta+Period");
    await page.keyboard.insertText("2");
    await expect(editorBody(page).locator("sub")).toHaveText("2");
    await page.keyboard.press("ControlOrMeta+Period");
    await page.keyboard.press("ControlOrMeta+Shift+Period");
    await page.keyboard.insertText("10");
    await expect(editorBody(page).locator("sup")).toHaveText("10");
  });
});
