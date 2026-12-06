import type { Page } from "@playwright/test";
import { isLocale, SOURCE_LOCALE } from "../../src/shared/i18n/index.js";
import { imageEditorText } from "../../src/renderer/image-editor/messages/index.js";
import { toolByKey } from "../../src/renderer/image-editor/tools.js";
import { editorBody, expect } from "./app.js";

/** 이미지 편집기를 사람처럼 다루는 손. 이미지 편집 시험과 샘플 노트 만들기가 함께 쓴다 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 화면 언어의 이미지 편집기 문구. 앱이 <html lang> 에 언어를 적는다 */
async function textOf(page: Page): Promise<ReturnType<typeof imageEditorText>> {
  const lang = await page.evaluate(() => document.documentElement.lang);
  return imageEditorText.in(isLocale(lang) ? lang : SOURCE_LOCALE);
}

/** 이미지 편집 창 */
export async function imageEditorDialog(page: Page): Promise<ReturnType<Page["getByRole"]>> {
  return page.getByRole("dialog", { name: (await textOf(page)).editorTitle });
}

/** 도구 글자를 누르고 그 도구가 켜진 뒤에 넘어간다(켜지기 전에 누르거나 끌지 않게) */
export async function chooseTool(page: Page, key: string): Promise<void> {
  const tool = toolByKey(key);
  if (tool === undefined) throw new Error(`도구 글자가 아니다: ${key}`);
  await page.keyboard.press(key);
  const name = `${(await textOf(page)).toolName(tool.id)} (${tool.key})`;
  await expect((await imageEditorDialog(page)).getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
}

/** 편집 화면에 맞춰 보이는 이미지의 자리. 엔진은 원본을 90% 안쪽에 맞추고, 원래 크기보다 키우지 않는다 */
export async function imageBox(page: Page, size: [number, number]): Promise<Box> {
  const stage = await page.locator(".image-stage").boundingBox();
  if (stage === null) throw new Error("캔버스가 없다");
  const zoom = Math.min(1, (stage.width * 0.9) / size[0], (stage.height * 0.9) / size[1]);
  const width = size[0] * zoom;
  const height = size[1] * zoom;
  return { x: stage.x + (stage.width - width) / 2, y: stage.y + (stage.height - height) / 2, width, height };
}

/** 이미지 위에서 비율 좌표(0~1)로 끈다 */
export async function drag(page: Page, box: Box, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(100);
}

export async function click(page: Page, box: Box, at: [number, number]): Promise<void> {
  await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1]);
  await page.waitForTimeout(100);
}

/** 이미지를 두 번 눌러 편집 화면을 연다. 엔진이 뜰 때까지 기다린다 */
export async function openImageEditor(page: Page, nth = 0): Promise<void> {
  await editorBody(page).locator("figure img").nth(nth).dblclick();
  await page.locator(".image-stage .excalidraw canvas").first().waitFor();
  // 엔진이 지난 편집을 쌓고 화면에 맞춘 뒤 편집 화면에 초점을 준다. 그때부터 키·끌기를 받는다
  await expect(await imageEditorDialog(page)).toBeFocused();
}

/** 편집기를 나간다(Esc 는 한 단계씩 물러난다) */
export async function leave(page: Page): Promise<void> {
  const editor = await imageEditorDialog(page);
  // 글을 쓰던 중이면 Esc 로 마치고 Ctrl+Enter 로 닫는다(물러날 것이 없으면 Esc 로 이미 닫힌다)
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  if ((await editor.count()) > 0) await page.keyboard.press("ControlOrMeta+Enter");
  await expect(editor).toHaveCount(0);
}
