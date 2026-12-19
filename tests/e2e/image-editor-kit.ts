import type { Page } from "@playwright/test";
import { NOTE_WIDTH } from "../../src/shared/render/note-width.js";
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

/** 화면 언어의 이미지 편집기 문구. <html lang> 은 편집 엔진이 바꾸므로 앱이 정한 언어를 묻는다 */
async function textOf(page: Page): Promise<ReturnType<typeof imageEditorText>> {
  return imageEditorText.in(await page.evaluate(() => window.devnote.app.locale));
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

/** 도구 막대 단추로 도구를 고른다. 도형·선을 고른 채 친 글자는 그 안에 들어가므로 그린 뒤에는 키 대신 쓴다 */
export async function clickTool(page: Page, key: string): Promise<void> {
  const tool = toolByKey(key);
  if (tool === undefined) throw new Error(`도구 글자가 아니다: ${key}`);
  const name = `${(await textOf(page)).toolName(tool.id)} (${tool.key})`;
  const button = (await imageEditorDialog(page)).getByRole("button", { name });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

/** 처음 연 편집 화면에서 이미지의 자리. 노트에 보이는 크기(노트 폭까지)로 열고, 화면보다 크면 90% 안쪽에 맞춘다 */
export async function imageBox(page: Page, size: [number, number]): Promise<Box> {
  const stage = await page.locator(".image-stage").boundingBox();
  if (stage === null) throw new Error("캔버스가 없다");
  const zoom = Math.min(1, NOTE_WIDTH / size[0], (stage.width * 0.9) / size[0], (stage.height * 0.9) / size[1]);
  const width = size[0] * zoom;
  const height = size[1] * zoom;
  return { x: stage.x + (stage.width - width) / 2, y: stage.y + (stage.height - height) / 2, width, height };
}

/**
 * 앱이 입력을 받아 걸어 둔 마무리(다음 틈 setTimeout 사슬·다음 그리기)가 다 돌 때까지 기다린다.
 * 고정 시간 대신 쓴다. Chromium 은 입력을 타이머보다 먼저 처리하므로 기다리지 않으면 다음 입력이 마무리를 앞지른다
 */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const drain = (left: number): void => {
          if (left === 0) resolve();
          else setTimeout(() => drain(left - 1), 0);
        };
        requestAnimationFrame(() => drain(4));
      }),
  );
}

/** 이미지 위에서 비율 좌표(0~1)로 끈다 */
export async function drag(page: Page, box: Box, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
  await page.mouse.up();
  await settled(page);
}

export async function click(page: Page, box: Box, at: [number, number]): Promise<void> {
  await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1]);
  await settled(page);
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
  await settled(page);
  // 저장 중(완료 버튼이 꺼짐)이면 곧 닫힌다. 그때 Ctrl+Enter 가 닫힌 뒤 노트에 닿으면 골라 둔 그림을 페이지 나누기로 바꾼다
  // 창이 있는지와 저장 중인지를 한 번에 본다(따로 물으면 그 사이에 닫힌 창을 기다린다)
  const idle = await page.evaluate(() => document.querySelector<HTMLButtonElement>(".image-editor-back")?.disabled === false);
  if (idle) await page.keyboard.press("ControlOrMeta+Enter");
  await expect(editor).toHaveCount(0);
}

/** 그 자리를 우클릭한 메뉴에 [묶기]·[풀기] 중 무엇이 있는지 보고 Esc 로 닫는다 */
export async function groupingOffered(page: Page, point: { readonly x: number; readonly y: number }): Promise<string[]> {
  const text = await textOf(page);
  await page.mouse.click(point.x, point.y, { button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const labels = await menu.getByRole("menuitem").locator("span").allTextContents();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return labels.filter((label) => label === text.group || label === text.ungroup);
}
