import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { editorBody, expect, noteFile, openNote, pasteImage, readText, seed, test } from "./app.js";
import { chooseTool, click, clickTool, drag, groupingOffered, imageBox, leave, openImageEditor, settled } from "./image-editor-kit.js";

const imageFolders = async (vault: string): Promise<string[]> => (await readdir(join(vault, "assets"))).filter((name) => name.startsWith("img_"));

async function pastedNote(page: Page, title: string): Promise<void> {
  await seed(page, `await v.createNote('', '${title}');`);
  await openNote(page, title);
  await editorBody(page).click();
  await pasteImage(page, 400, 200);
  await expect(editorBody(page).locator("figure img")).toHaveCount(1);
}


interface SavedElement {
  readonly type: string;
  readonly text?: string;
  readonly strokeColor: string;
  readonly strokeWidth?: number;
  readonly backgroundColor: string;
  readonly customData?: { readonly devnote?: string };
  readonly groupIds?: readonly string[];
}

async function savedScene(vault: string, folder: string): Promise<{ version: number; crop: { w: number } | null; elements: SavedElement[] }> {
  return JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8"));
}

test.describe("이미지 편집", () => {
  test("Esc 는 도구 → 고른 것 순서로 물러나고, 물러날 것이 없으면 그린 것을 저장하고 닫는다", async ({ page, vault }) => {
    await pastedNote(page, "물러나기");
    const [folder] = await imageFolders(vault);
    if (folder === undefined) throw new Error("이미지 폴더가 없다");
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    await clickTool(page, "r");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.2], [0.5, 0.6]);
    await page.keyboard.press("Escape");
    await settled(page);
    await expect(editor).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Escape");
    await settled(page);
    await expect(editor).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.some((element) => element.type === "rectangle"), { timeout: 6000 }).toBe(true);
  });

  test("사진 밖으로 나간 표시는 캔버스를 넓히고, 노트의 이미지 크기도 따라 바뀐다", async ({ page, vault }) => {
    await pastedNote(page, "넓히기");
    const [folder] = await imageFolders(vault);
    if (folder === undefined) throw new Error("이미지 폴더가 없다");
    await openImageEditor(page);
    await clickTool(page, "r");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.6, 0.4], [1.3, 0.8]);
    await leave(page);

    const pngWidth = async (): Promise<number> => (await readFile(join(vault, "assets", folder, "composite.png"))).readUInt32BE(16);
    const pngHeight = async (): Promise<number> => (await readFile(join(vault, "assets", folder, "composite.png"))).readUInt32BE(20);
    await expect.poll(pngWidth, { timeout: 6000 }).toBeGreaterThan(520);
    expect(await pngHeight()).toBe(200);
    const width = await pngWidth();
    await expect(editorBody(page).locator("figure img")).toHaveAttribute("width", String(width));
    await expect.poll(() => readText(noteFile(vault, "넓히기.html")), { timeout: 6000 }).toContain(`width="${width}" height="200"`);
  });

  test("처음 열면 선택 도구다. 다시 열어도 앱을 켜 둔 동안은 지난 편집을 되돌릴 수 있다", async ({ page, vault }) => {
    await pastedNote(page, "이어 되돌리기");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    await expect(editor.getByRole("button", { name: "선택 (V)" })).toHaveAttribute("aria-pressed", "true");
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "r");
    await drag(page, box, [0.2, 0.2], [0.5, 0.6]);
    await leave(page);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.length, { timeout: 6000 }).toBe(1);

    await openImageEditor(page);
    await editor.getByRole("button", { name: "되돌리기" }).click();
    await settled(page);
    await leave(page);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.length, { timeout: 6000 }).toBe(0);
  });

  test("직선 화살표는 가운데를 끌면 통째로 옮겨지고 곧게 남는다. 패널에서 곡선으로 바꾸면 노란 조절점을 끌어 휘고, 우클릭으로 점을 지운다", async ({ page, vault }) => {
    await pastedNote(page, "곡선");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    await clickTool(page, "a");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.6], [0.8, 0.6]);
    await clickTool(page, "v");
    await click(page, box, [0.5, 0.6]);
    await drag(page, box, [0.5, 0.6], [0.5, 0.7]);
    type SavedArrow = { points: number[][]; customData?: { connector?: string; curve?: number[][] } };
    const arrow = async () => (await savedScene(vault, folder)).elements.find((element) => element.type === "arrow") as unknown as SavedArrow | undefined;

    await click(page, box, [0.5, 0.7]);
    await editor.getByRole("radio", { name: "곡선" }).click();
    const handle = editor.getByRole("slider", { name: "곡선 조절점" });
    await expect(handle).toHaveCount(1);
    const at = await handle.boundingBox();
    if (at === null) throw new Error("조절점이 없다");
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    // 붙지 않은 곡선은 처음에 살짝 휘어 있다. 그보다 충분히 위로 끈다
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2 - 120, { steps: 8 });
    await page.mouse.up();
    await settled(page);
    await leave(page);
    await expect.poll(async () => (await arrow())?.customData?.curve?.length, { timeout: 6000 }).toBe(1);
    const curved = await arrow();
    expect(curved?.customData?.connector).toBe("curved");
    // 곡선은 홀수 개 점으로 그리고, 가운데 점이 끈 쪽(위)으로 올라간다
    const points = curved?.points ?? [];
    expect(points.length % 2).toBe(1);
    expect(points[(points.length - 1) / 2]?.[1] ?? 0).toBeLessThan(-40);

    await openImageEditor(page);
    // 곡선은 끈 점을 지난다
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2 - 120);
    await settled(page);
    const moved = await handle.boundingBox();
    if (moved === null) throw new Error("조절점이 없다");
    await page.mouse.click(moved.x + moved.width / 2, moved.y + moved.height / 2, { button: "right" });
    await page.getByRole("menuitem", { name: "점 삭제" }).click();
    await leave(page);
    await expect.poll(async () => (await arrow())?.customData?.curve?.length, { timeout: 6000 }).toBe(0);
  });

test("화살표를 그리고 가운데를 끈 뒤 빈 곳을 두 번 눌러도 점 편집에 걸리지 않고, 그다음 끌기로 새 화살표가 그려진다", async ({ page, vault }) => {
    await pastedNote(page, "두 번 누르기");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    await clickTool(page, "a");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.6], [0.8, 0.6]);
    await click(page, box, [0.5, 0.6]);
    await drag(page, box, [0.5, 0.6], [0.5, 0.3]);
    await page.mouse.dblclick(box.x + box.width * 0.3, box.y + box.height * 0.9);
    await drag(page, box, [0.3, 0.9], [0.7, 0.9]);
    await leave(page);
    // 직선은 가운데를 끌어도 곧게 남고, 새로 그린 화살표가 하나 더 있다
    const arrowPoints = async () => (await savedScene(vault, folder)).elements.filter((element) => element.type === "arrow").map((element) => (element as unknown as { points: number[][] }).points.length).sort();
    await expect.poll(arrowPoints, { timeout: 6000 }).toEqual([2, 2]);
  });

  test("편집을 마친 뒤 노트에서 Ctrl+Z 를 누르면 글자 편집과 같은 순서로 이미지 편집이 되돌아가고, Ctrl+Y 로 다시 된다", async ({ page, vault }) => {
    await pastedNote(page, "이미지 되돌리기");
    const [folder = ""] = await imageFolders(vault);
    const marks = async () => (await savedScene(vault, folder)).elements.length;
    const composite = () => readFile(join(vault, "assets", folder, "composite.png"));
    const beforeEdit = await composite();
    await openImageEditor(page);
    await clickTool(page, "r");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.2], [0.6, 0.7]);
    await leave(page);
    await expect.poll(marks, { timeout: 6000 }).toBe(1);
    await expect.poll(async () => (await composite()).equals(beforeEdit)).toBe(false);
    const afterEdit = await composite();

    // 그림 아래에 글을 쓰고, 되돌리기는 글 → 이미지 편집 순서로 간다
    await editorBody(page).locator("p").last().click();
    await page.keyboard.type("뒤에 쓴 글");
    await expect(editorBody(page)).toContainText("뒤에 쓴 글");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorBody(page)).not.toContainText("뒤에 쓴 글");
    expect(await marks()).toBe(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(marks, { timeout: 6000 }).toBe(0);
    // 합성 그림도 편집 전·후 그대로 돌아간다
    await expect.poll(async () => (await composite()).equals(beforeEdit)).toBe(true);

    await page.keyboard.press("ControlOrMeta+y");
    await expect.poll(marks, { timeout: 6000 }).toBe(1);
    await expect.poll(async () => (await composite()).equals(afterEdit)).toBe(true);
  });

  test("편집기가 열린 채 창을 닫으면 종료할지 묻고, 취소하면 그대로, 종료하면 바꾼 것을 저장하고 닫는다", async ({ app, page, vault }) => {
    await pastedNote(page, "닫기");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "r");
    await drag(page, box, [0.2, 0.2], [0.5, 0.6]);
    const requestClose = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await requestClose();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("DevNote 를 종료할까요?");
    await expect(dialog).toContainText("저장하고 종료합니다");
    await dialog.getByRole("button", { name: "취소" }).click();
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(app.windows()).toHaveLength(1);

    const closed = app.waitForEvent("close");
    await requestClose();
    // 누르면 창이 닫히므로 누르기 뒤의 기다림이 없는 dispatchEvent 로 누른다
    await page.getByRole("alertdialog").getByRole("button", { name: "종료" }).dispatchEvent("click");
    await closed;
    expect((await savedScene(vault, folder)).elements).toHaveLength(1);
  });

  test("방금 그린 개체에는 패널 설정이 바로 들어가고, 도구를 바꾸면 앞으로 그릴 것에만 들어간다. 쓰는 중 글자 크기도 바로 바뀐다", async ({ page, vault }) => {
    await pastedNote(page, "바로 반영");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    const panel = page.locator(".image-tool-panel");
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "a");
    await drag(page, box, [0.1, 0.2], [0.6, 0.2]);
    await panel.getByRole("radio", { name: "열린 화살표" }).click();
    await clickTool(page, "r");
    await panel.getByRole("radio", { name: "긴 점선" }).click();
    await clickTool(page, "t");
    await click(page, box, [0.1, 0.6]);
    // 글상자 입력 칸이 뜬 뒤에 친다
    await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.insertText("크기");
    await panel.getByRole("button", { name: "글자 크기 늘리기" }).click();
    // 패널 단추는 초점을 가져가지 않는다. 쓰던 칸에 그대로 이어 친다
    await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.insertText(" 바로");
    await leave(page);
    const scene = async () => (await savedScene(vault, folder)).elements as unknown as { type: string; endArrowhead?: string; strokeStyle: string; fontSize?: number; text?: string }[];
    await expect.poll(async () => (await scene()).length, { timeout: 6000 }).toBe(3);
    const arrow = (await scene()).find((element) => element.type === "arrow");
    expect(arrow?.endArrowhead).toBe("arrow");
    expect(arrow?.strokeStyle).toBe("solid");
    const text = (await scene()).find((element) => element.type === "text");
    expect(text?.text).toBe("크기 바로");
    expect(text?.fontSize).toBe(20);
  });

  test("캡처에서도 사각형을 그린 뒤 글자를 치면 그 안에 쓰고, 고른 것이 없으면 글자 키가 도구를 바꾼다", async ({ page, vault }) => {
    await pastedNote(page, "도구 키");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    await chooseTool(page, "r");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.2], [0.5, 0.6]);
    await page.keyboard.type("ab");
    await expect(page.locator(".image-stage textarea")).toHaveValue("ab");
    // Esc 한 번은 글쓰기를 마치고 선택 도구로 그 상자를 고른다. 다음 Esc 가 고르기를 푼다(한 번 더면 닫힌다)
    await page.keyboard.press("Escape");
    await expect(page.locator(".image-stage textarea")).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "이미지 편집" }).getByRole("button", { name: "선택 (V)" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await chooseTool(page, "a");
    await leave(page);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.some((element) => element.type === "text" && (element as unknown as { text: string }).text === "ab")).toBe(true);
  });

  for (const [name, key] of [["화살표 선", "a"], ["선", "l"]] as const) {
    test(`고른 ${name}을 끌면 양 끝 손잡이가 함께 움직인다`, async ({ page }) => {
      await pastedNote(page, "손잡이");
      await openImageEditor(page);
      const box = await imageBox(page, [400, 200]);
      await clickTool(page, key);
      await drag(page, box, [0.2, 0.3], [0.6, 0.3]);
      await clickTool(page, "v");
      await click(page, box, [0.4, 0.3]);
      const ends = page.locator(".image-curve-end");
      await expect(ends).toHaveCount(2);
      const places = async (): Promise<number[]> => (await Promise.all([ends.first().boundingBox(), ends.last().boundingBox()])).flatMap((end) => [end?.x ?? 0, end?.y ?? 0]);
      const before = await places();
      await drag(page, box, [0.4, 0.3], [0.5, 0.6]);
      const [dx, dy] = [box.width * 0.1, box.height * 0.3];
      await expect.poll(async () => (await places()).every((value, index) => Math.abs(value - (before[index] ?? 0) - (index % 2 === 0 ? dx : dy)) < 6)).toBe(true);
      await leave(page);
    });
  }

  test("굵기는 도구마다 따로 기억한다", async ({ page }) => {
    await pastedNote(page, "도구별 굵기");
    await openImageEditor(page);
    const panel = page.locator(".image-tool-panel");
    const level = panel.getByRole("slider", { name: "굵기" });
    await clickTool(page, "r");
    await level.fill("8");
    await clickTool(page, "a");
    await expect(level).toHaveValue("4");
    await clickTool(page, "r");
    await expect(level).toHaveValue("8");
    await leave(page);
  });

  test("더블클릭으로 열어 사각형을 그리고 나가면 scene.json(버전 2)과 합성 결과가 바뀐다", async ({ page, vault }) => {
    await pastedNote(page, "편집");
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    await clickTool(page, "r");
    await expect(editor.getByRole("button", { name: "사각형 (R)" })).toHaveAttribute("aria-pressed", "true");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.2], [0.6, 0.7]);
    await leave(page);

    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.map((element) => [element.type, element.strokeColor])).toEqual([["rectangle", "#f03e3e"]]);
    expect((await savedScene(vault, folder)).version).toBe(2);
    const original = await readFile(join(vault, "assets", folder, "original.png"));
    await expect.poll(async () => (await readFile(join(vault, "assets", folder, "composite.png"))).equals(original)).toBe(false);
    await expect(editorBody(page).locator("figure img")).toHaveAttribute("src", /\?v=1$/);
  });

  test("그린 뒤에도 같은 도구가 남고 그린 것이 골라진다. 화살표 키·끌기로 옮기고, 다른 곳을 끌면 새로 그리고, Delete 로 지운다", async ({ page, vault }) => {
    await pastedNote(page, "도구");
    const [folder = ""] = await imageFolders(vault);
    const before = await readFile(join(vault, "assets", folder, "scene.json"), "utf8");
    await openImageEditor(page);
    await leave(page);
    expect(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).toBe(before);

    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "o");
    await drag(page, box, [0.1, 0.1], [0.3, 0.4]);
    await expect(editor.getByRole("button", { name: "동그라미 (O)" })).toHaveAttribute("aria-pressed", "true");
    for (let step = 0; step < 5; step += 1) await page.keyboard.press("ArrowRight");
    // 고른 것 안에서 끌면 옮긴다(새로 그리지 않는다)
    await drag(page, box, [0.2, 0.25], [0.2, 0.55]);
    // 다른 곳에서 끌면 새로 그리고, 새것이 골라진다
    await drag(page, box, [0.6, 0.1], [0.8, 0.4]);
    await drag(page, box, [0.6, 0.6], [0.8, 0.9]);
    await page.keyboard.press("Delete");
    await expect(editor.getByRole("button", { name: "동그라미 (O)" })).toHaveAttribute("aria-pressed", "true");
    await leave(page);
    const ellipses = async () => ((await savedScene(vault, folder)).elements as unknown as { type: string; x: number; y: number }[]).filter((element) => element.type === "ellipse");
    await expect.poll(async () => (await ellipses()).length, { timeout: 6000 }).toBe(2);
    const [moved, kept] = await ellipses();
    // 40·20 에서 그려 오른쪽 5, 아래 60 옮겼다
    expect(moved?.x).toBeCloseTo(45, -1);
    expect(moved?.y).toBeCloseTo(80, -1);
    expect(kept?.x).toBeCloseTo(240, -1);
    expect(kept?.y).toBeCloseTo(20, -1);
  });

  test("선·화살표는 그린 뒤 끝 손잡이로 고칠 수 있고, 선에서 떨어진 곳을 끌면 새로 그린다. 형광펜은 그린 뒤 고르지 않아 이어 긋는다", async ({ page, vault }) => {
    await pastedNote(page, "선 고르기");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "a");
    await drag(page, box, [0.1, 0.1], [0.5, 0.9]);
    // 첫 화살표의 상자 안이지만 선에서 먼 곳: 새로 그린다
    await drag(page, box, [0.45, 0.2], [0.9, 0.5]);
    // 새 화살표의 끝 손잡이를 끌면 끝이 옮겨진다
    await drag(page, box, [0.9, 0.5], [0.95, 0.9]);
    await clickTool(page, "h");
    await drag(page, box, [0.1, 0.5], [0.4, 0.5]);
    // 앞 형광펜에 겹쳐 시작해도 옮기지 않고 새로 긋는다
    await drag(page, box, [0.15, 0.52], [0.4, 0.6]);
    await leave(page);
    type Saved = { type: string; x: number; y: number; width: number; height: number; customData?: { devnote?: string } };
    const elements = async () => (await savedScene(vault, folder)).elements as unknown as Saved[];
    await expect.poll(async () => (await elements()).length, { timeout: 6000 }).toBe(4);
    const [first, second] = (await elements()).filter((element) => element.type === "arrow");
    expect([first?.x, first?.y, first?.width, first?.height].map((value) => Math.round((value ?? 0) / 10))).toEqual([4, 2, 16, 16]);
    expect([second?.x, second?.y, second?.width, second?.height].map((value) => Math.round((value ?? 0) / 10))).toEqual([18, 4, 20, 14]);
    const highlights = (await elements()).filter((element) => element.customData?.devnote === "highlight");
    expect(highlights.map((element) => Math.round(element.x / 10))).toEqual([4, 6]);
  });

  test("그린 것의 모서리 손잡이를 끌면 그리던 도구 그대로 크기가 바뀐다. 번호도 찍은 뒤 골라져 옮길 수 있다", async ({ page, vault }) => {
    await pastedNote(page, "손잡이");
    const [folder = ""] = await imageFolders(vault);
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.2], [0.3, 0.5]);
    const corner = { x: box.x + box.width * 0.3 + 6, y: box.y + box.height * 0.5 + 6 };
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + box.width * 0.2, corner.y + box.height * 0.2, { steps: 8 });
    await page.mouse.up();
    await settled(page);
    await expect(editor.getByRole("button", { name: "사각형 (R)" })).toHaveAttribute("aria-pressed", "true");

    await clickTool(page, "n");
    await click(page, box, [0.7, 0.3]);
    await page.keyboard.press("ArrowDown");
    await click(page, box, [0.9, 0.7]);
    await leave(page);
    const scene = async () => (await savedScene(vault, folder)).elements as unknown as { type: string; x: number; y: number; width: number; text?: string }[];
    await expect.poll(async () => (await scene()).filter((element) => element.type === "text").map((element) => element.text), { timeout: 6000 }).toEqual(["1", "2"]);
    const rect = (await scene()).find((element) => element.type === "rectangle");
    expect(rect?.width).toBeGreaterThan(140);
  });

  test("빈 곳에서 끌어 여러 개를 고르면 공통 설정만 보이고, 색을 바꾸면 색만 모두 바뀐다. Delete 로 지우고 Ctrl+Z 로 되살린다", async ({ page, vault }) => {
    await pastedNote(page, "고르기");
    await openImageEditor(page);
    const panel = page.getByRole("complementary", { name: "설정" });
    await clickTool(page, "r");
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.1, 0.2], [0.3, 0.5]);
    await clickTool(page, "r");
    await drag(page, box, [0.35, 0.2], [0.45, 0.5]);
    // 방금 그린 두 번째 사각형만 굵게
    await panel.getByRole("slider", { name: "굵기" }).fill("8");
    await clickTool(page, "a");
    await drag(page, box, [0.5, 0.2], [0.8, 0.6]);
    await clickTool(page, "v");
    await drag(page, box, [0.02, 0.05], [0.95, 0.9]);
    await expect(panel.getByRole("heading")).toContainText("외 2개");
    // 종류가 섞이면 공통 설정만 보인다
    await expect(panel.locator(".image-panel-label")).toHaveText(["선 색", "굵기", "선 종류"]);
    await panel.getByRole("radio", { name: "파랑" }).first().click();
    await page.keyboard.press("Delete");
    await page.keyboard.press("ControlOrMeta+z");
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.map((element) => [element.type, element.strokeColor])).toEqual([
      ["rectangle", "#1c7ed6"],
      ["rectangle", "#1c7ed6"],
      ["arrow", "#1c7ed6"],
    ]);
    // 색만 바꿨으니 굵기는 저마다 그대로다
    const [thin, thick] = (await savedScene(vault, folder)).elements.map((element) => element.strokeWidth ?? 0);
    expect(thick).toBeGreaterThan(thin ?? 0);
  });

  test("번호를 고르고 Esc 로 고르기를 풀면 묶음 점선도 사라진다", async ({ page }) => {
    await pastedNote(page, "번호 풀기");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    // 엔진이 개체 위에 그린 고르기 표시(점선·손잡이)의 칠한 점 수
    const selectionInk = (): Promise<number> =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.interactive");
        const context = canvas?.getContext("2d");
        if (canvas === null || canvas === undefined || context === null || context === undefined) return -1;
        const alpha = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let inked = 0;
        for (let index = 3; index < alpha.length; index += 4) if ((alpha[index] ?? 0) > 0) inked += 1;
        return inked;
      });
    const away = (): Promise<void> => page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.95);
    await away();
    await settled(page);
    const bare = await selectionInk();
    await clickTool(page, "n");
    await click(page, box, [0.5, 0.5]);
    await clickTool(page, "v");
    await click(page, box, [0.5, 0.5]);
    await expect(page.locator(".image-tool-panel h2")).toContainText("번호");
    await away();
    await expect.poll(selectionInk).toBeGreaterThan(bare);
    await page.keyboard.press("Escape");
    await expect(page.locator(".image-tool-panel h2")).not.toContainText("번호");
    await expect.poll(selectionInk).toBe(bare);
    await leave(page);
  });

  test("이미지 편집에서도 둘 이상 골라 우클릭하면 [묶기], 묶음을 우클릭하면 [풀기]가 있다", async ({ page, vault }) => {
    await pastedNote(page, "번호 묶기");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "n");
    await click(page, box, [0.2, 0.5]);
    await click(page, box, [0.6, 0.5]);
    await clickTool(page, "v");
    const counter = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.5 };
    await click(page, box, [0.2, 0.5]);
    expect(await groupingOffered(page, counter)).toEqual([]);
    await drag(page, box, [0.02, 0.05], [0.95, 0.9]);
    expect(await groupingOffered(page, counter)).toEqual(["묶기"]);
    await page.mouse.click(counter.x, counter.y, { button: "right" });
    await page.getByRole("menuitem", { name: "묶기" }).click();
    expect(await groupingOffered(page, counter)).toEqual(["풀기"]);
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    // 번호마다 제 묶음(동그라미+숫자) 바깥에 새 묶음 하나를 함께 둔다
    await expect.poll(async () => (await savedScene(vault, folder)).elements.map((element) => element.groupIds?.length)).toEqual([2, 2, 2, 2]);
    const outer = new Set((await savedScene(vault, folder)).elements.map((element) => element.groupIds?.at(-1)));
    expect(outer.size).toBe(1);
  });

  test("번호: Ctrl+클릭으로 여러 개를 골라 색을 함께 바꾸고, 다시 Ctrl+클릭하면 빠진다", async ({ page, vault }) => {
    await pastedNote(page, "번호 여러 개");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    const panel = page.locator(".image-tool-panel");
    await clickTool(page, "n");
    for (const x of [0.2, 0.5, 0.8]) await click(page, box, [x, 0.5]);
    await clickTool(page, "v");
    const ctrlClick = async (x: number): Promise<void> => {
      await page.keyboard.down("ControlOrMeta");
      await click(page, box, [x, 0.5]);
      await page.keyboard.up("ControlOrMeta");
    };
    // 제목은 번호 하나를 개체 하나로 센다(속으로는 동그라미와 숫자 둘)
    const heading = panel.getByRole("heading").first();
    await click(page, box, [0.2, 0.5]);
    await expect(heading).toHaveText("번호");
    await ctrlClick(0.5);
    await ctrlClick(0.8);
    await expect(heading).toHaveText("번호 외 2개");
    await ctrlClick(0.5);
    await expect(heading).toHaveText("번호 외 1개");
    await panel.getByRole("radio", { name: "파랑" }).first().click();
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    // 숫자 색은 고른 번호에만 들어간다
    const numberColors = async () => (await savedScene(vault, folder)).elements.filter((element) => element.type === "text").map((element) => [element.text, element.strokeColor]);
    await expect.poll(numberColors).toEqual([["1", "#1c7ed6"], ["2", "#ffffff"], ["3", "#1c7ed6"]]);
  });

  test("번호: 숫자가 동그라미 한가운데에 그려진다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '번호 가운데');");
    await openNote(page, "번호 가운데");
    await editorBody(page).click();
    // 픽셀로 재므로 번호가 크게 찍히는 큰 그림을 쓴다
    await pasteImage(page, 3200, 1600);
    await expect(editorBody(page).locator("figure img")).toHaveCount(1);
    await openImageEditor(page);
    const box = await imageBox(page, [3200, 1600]);
    await clickTool(page, "n");
    for (let index = 0; index < 8; index += 1) await click(page, box, [0.08 + index * 0.12, 0.5]);
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    /** 숫자 픽셀의 세로 중심이 동그라미 중심에서 벗어난 정도(지름에 대한 비율) 중 가장 큰 것 */
    const worstOffset = async (): Promise<number> => {
      const scene = JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")) as { elements: { type: string; x: number; y: number; width: number }[] };
      const circles = scene.elements.filter((element) => element.type === "ellipse").map(({ x, y, width }) => ({ x, y, width }));
      if (circles.length !== 8) return Number.POSITIVE_INFINITY;
      const png = await readFile(join(vault, "assets", folder, "composite.png"), "base64").catch(() => null);
      if (png === null) return Number.POSITIVE_INFINITY;
      return page.evaluate(
        async ({ png, circles }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d");
          if (context === null) return Number.POSITIVE_INFINITY;
          context.drawImage(image, 0, 0);
          const offsets = circles.map((circle) => {
            const size = Math.ceil(circle.width);
            const { data } = context.getImageData(Math.floor(circle.x), Math.floor(circle.y), size, size);
            let top = size;
            let bottom = -1;
            for (let y = 0; y < size; y += 1) {
              for (let x = 0; x < size; x += 1) {
                // 빨간 동그라미 안의 흰 숫자만 본다
                const at = (y * size + x) * 4;
                if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) > size * 0.42 || (data[at + 1] ?? 0) < 160 || (data[at + 2] ?? 0) < 160) continue;
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
              }
            }
            return bottom < 0 ? Number.POSITIVE_INFINITY : Math.abs((top + bottom + 1) / 2 - size / 2) / size;
          });
          return Math.max(...offsets);
        },
        { png, circles },
      );
    };
    await expect.poll(worstOffset).toBeLessThan(0.015);
  });

  test("번호: 쉬지 않고 빠르게 세 번 찍어도 1·2·3 이 모두 제자리에 생긴다", async ({ page, vault }) => {
    await pastedNote(page, "빠른 번호");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "n");
    // 사람이 연달아 누르듯 기다리지 않고 누른다. 바쁠 때 앞 누르기의 마무리보다 다음 누르기가 먼저 와도 번호가 빠지지 않아야 한다
    for (const x of [0.2, 0.5, 0.8]) await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.5);
    await expect(page.locator(".image-tool-panel").getByRole("spinbutton", { name: "다음 번호" })).toHaveValue("4");
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.filter((element) => element.type === "text").map((element) => element.text).sort()).toEqual(["1", "2", "3"]);
  });

  test("번호: 1·2·3 을 찍고 3 을 지운 뒤 다시 찍으면 3, 번호를 고르고 숫자 키를 누르면 그 번호가 된다", async ({ page, vault }) => {
    await pastedNote(page, "번호");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "n");
    for (const x of [0.2, 0.5, 0.8]) await click(page, box, [x, 0.5]);
    const nextNumber = page.locator(".image-tool-panel").getByRole("spinbutton", { name: "다음 번호" });
    await expect(nextNumber).toHaveValue("4");
    await clickTool(page, "v");
    await click(page, box, [0.8, 0.5]);
    await page.keyboard.press("Delete");
    await clickTool(page, "n");
    // 3 을 지운 것이 반영된 뒤에 찍는다. 찍은 번호가 생기면 다음 번호가 4 로 오른다
    await expect(nextNumber).toHaveValue("3");
    await click(page, box, [0.8, 0.8]);
    await expect(nextNumber).toHaveValue("4");
    await clickTool(page, "v");
    await click(page, box, [0.2, 0.5]);
    await page.keyboard.press("7");
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect
      .poll(async () => (await savedScene(vault, folder)).elements.filter((element) => element.type === "text").map((element) => element.text).sort())
      .toEqual(["2", "3", "7"]);
  });

  test("번호: 다음 번호를 정하고 찍은 뒤 Ctrl+Z 면 번호가 돌아가고, 번호가 아닌 것을 되돌리면 그대로다", async ({ page }) => {
    await pastedNote(page, "번호 되돌리기");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.3, 0.4]);
    await clickTool(page, "n");
    const nextNumber = page.locator(".image-tool-panel").getByRole("spinbutton", { name: "다음 번호" });
    await nextNumber.fill("5");
    await click(page, box, [0.6, 0.5]);
    await click(page, box, [0.8, 0.5]);
    await expect(nextNumber).toHaveValue("7");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(nextNumber).toHaveValue("6");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(nextNumber).toHaveValue("7");
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(nextNumber).toHaveValue("5");
    // 남은 되돌리기는 사각형이다. 번호는 그대로다
    await page.keyboard.press("ControlOrMeta+z");
    await expect(nextNumber).toHaveValue("5");
    await leave(page);
  });

  test("텍스트: 누르면 바로 쓰고, 패널에서 배경을 고르면 글상자 바탕이 칠해진다", async ({ page, vault }) => {
    await pastedNote(page, "글자");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "t");
    await click(page, box, [0.2, 0.4]);
    await expect(page.locator(".image-stage textarea")).toBeFocused();
    await page.keyboard.insertText("여기를 체크");
    // Esc 로 쓰기를 마치면 선택 도구가 되고 그 글상자를 고른다
    await page.keyboard.press("Escape");
    await expect(page.locator(".image-stage textarea")).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "이미지 편집" }).getByRole("button", { name: "선택 (V)" })).toHaveAttribute("aria-pressed", "true");
    const panel = page.getByRole("complementary", { name: "설정" });
    await expect(panel.getByRole("heading")).toHaveText("텍스트");
    await panel.getByRole("radiogroup", { name: "배경" }).getByRole("radio", { name: "연한노랑" }).click();
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect
      .poll(async () => (await savedScene(vault, folder)).elements.map((element) => [element.type, element.customData?.devnote ?? null, element.type === "text" ? element.text : element.backgroundColor]))
      .toEqual([
        ["rectangle", "textbox", "#ffec99"],
        ["text", null, "여기를 체크"],
      ]);
  });

  test("자르기: 액자 모서리를 끌고 바깥을 누르면 적용되고 합성 결과가 잘린다. 다시 열어 원래 크기로 되돌린다", async ({ page, vault }) => {
    await pastedNote(page, "자르기");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "r");
    await drag(page, box, [0.8, 0.2], [0.95, 0.5]);
    await clickTool(page, "c");
    const corner = page.locator('[data-crop-handle="se"]');
    await expect(corner).toBeVisible();
    const grip = await corner.boundingBox();
    if (grip === null) throw new Error("손잡이가 없다");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 10 });
    await page.mouse.up();
    const stage = await page.locator(".image-stage").boundingBox();
    await page.mouse.click(stage!.x + 12, stage!.y + 12);
    await expect(corner).toHaveCount(0);
    await leave(page);

    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).crop?.w ?? 400, { timeout: 6000 }).toBeLessThan(220);
    const pngWidth = async () => (await readFile(join(vault, "assets", folder, "composite.png"))).readUInt32BE(16);
    await expect.poll(pngWidth).toBe((await savedScene(vault, folder)).crop?.w);
    expect((await readFile(join(vault, "assets", folder, "original.png"))).readUInt32BE(16)).toBe(400);

    await openImageEditor(page);
    await clickTool(page, "c");
    await page.getByRole("button", { name: "원래 크기로" }).click();
    await page.getByRole("button", { name: /적용/ }).click();
    await leave(page);
    await expect.poll(async () => (await savedScene(vault, folder)).crop, { timeout: 6000 }).toBeNull();
    expect((await savedScene(vault, folder)).elements).toHaveLength(1);
    await expect.poll(pngWidth).toBe(400);
  });

  test("캔버스를 넓혔으면 자르기 틀이 넓힌 캔버스 전체로 잡히고, Esc 는 자르기를 취소한다", async ({ page, vault }) => {
    await pastedNote(page, "넓혀 자르기");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "r");
    await drag(page, box, [0.7, 0.3], [1.3, 0.7]);
    await clickTool(page, "c");
    const frame = await page.locator('[data-crop-handle="move"]').boundingBox();
    expect(frame?.width ?? 0).toBeGreaterThan(box.width * 1.25);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-crop-handle="move"]')).toHaveCount(0);
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.length, { timeout: 6000 }).toBe(1);
    expect((await savedScene(vault, folder)).crop).toBeNull();
  });

  test("노트 안에서 복사해 둘이 된 이미지를 편집하면 그 블록만 사본으로 떨어져 나간다", async ({ page, vault }) => {
    await pastedNote(page, "복사");
    const original = await editorBody(page).locator("figure").first().getAttribute("data-img");
    await editorBody(page).locator("figure img").click();
    await page.keyboard.press("ControlOrMeta+c");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(editorBody(page).locator("figure")).toHaveCount(2);

    await openImageEditor(page, 1);
    const box = await imageBox(page, [400, 200]);
    await drag(page, box, [0.2, 0.2], [0.5, 0.5]);
    await leave(page);
    const ids = await editorBody(page).locator("figure").evaluateAll((figures) => figures.map((figure) => figure.getAttribute("data-img")));
    expect(ids[0]).toBe(original);
    expect(ids[1]).not.toBe(original);
    expect(await imageFolders(vault)).toHaveLength(2);
    expect((await savedScene(vault, original ?? "")).elements).toEqual([]);
    await expect.poll(() => readText(noteFile(vault, "복사.html")), { timeout: 6000 }).toContain(`data-img="${ids[1]}"`);
  });

  test("composite.png 를 지우면 원본과 scene.json 으로 다시 만들어진다(버전 1 장면도)", async ({ page, vault }) => {
    await pastedNote(page, "되살리기");
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(() => readText(noteFile(vault, "되살리기.html")), { timeout: 6000 }).toContain(`data-img="${folder}"`);
    // 앱이 직접 그리던 때의 장면(버전 1)
    await writeFile(
      join(vault, "assets", folder, "scene.json"),
      JSON.stringify({ version: 1, base: { w: 400, h: 200 }, crop: null, shapes: [{ type: "rect", x: 40, y: 40, w: 120, h: 80, stroke: "#f03e3e", width: 3, fill: null }, { type: "counter", cx: 300, cy: 100, value: 4, fill: "#1c7ed6", textColor: "#ffffff", size: 16 }] }),
    );
    const composite = join(vault, "assets", folder, "composite.png");
    const original = await readFile(join(vault, "assets", folder, "original.png"));
    await rm(composite);
    await page.evaluate("location.reload()");
    await openNote(page, "되살리기");
    await expect.poll(() => editorBody(page).locator("figure img").evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(400);
    expect((await readFile(composite)).equals(original)).toBe(false);

    // 버전 1 은 열어서 고치면 버전 2 로 저장되고, 번호는 이어서 5 다
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "n");
    await click(page, box, [0.5, 0.8]);
    await leave(page);
    await expect.poll(async () => (await savedScene(vault, folder)).version).toBe(2);
    const scene = await savedScene(vault, folder);
    expect(scene.elements.filter((element) => element.type === "text").map((element) => element.text)).toEqual(["4", "5"]);
    expect(scene.elements[0]).toMatchObject({ type: "rectangle", strokeColor: "#f03e3e" });
  });

  test("모자이크 영역의 원본 픽셀은 합성 결과에서 되살릴 수 없다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '가리기');");
    await openNote(page, "가리기");
    await editorBody(page).click();
    // 1px 마다 검정·흰색이 바뀌는 줄무늬. 블록 평균을 내면 회색 한 가지만 남는다
    await editorBody(page).evaluate(async (target) => {
      const canvas = document.createElement("canvas");
      canvas.width = 200;
      canvas.height = 100;
      const context = canvas.getContext("2d")!;
      for (let x = 0; x < 200; x += 1) {
        context.fillStyle = x % 2 === 0 ? "#000000" : "#ffffff";
        context.fillRect(x, 0, 1, 100);
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      const data = new DataTransfer();
      data.items.add(new File([blob!], "stripes.png", { type: "image/png" }));
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(editorBody(page).locator("figure img")).toHaveCount(1);
    await openImageEditor(page);
    const box = await imageBox(page, [200, 100]);
    await clickTool(page, "m");
    await drag(page, box, [-0.1, -0.1], [1.1, 1.1]);
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.map((element) => element.customData?.devnote)).toEqual(["mosaic"]);

    const distinctInFirstBlock = () =>
      page.evaluate(async (imageId) => {
        const blob = await (await fetch(`devnote-asset://${imageId}/composite.png?check=${Date.now()}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, 6, 6).data;
        return new Set(Array.from({ length: 36 }, (_, index) => pixels[index * 4])).size;
      }, folder);
    await expect.poll(distinctInFirstBlock).toBe(1);
  });

  test("형광펜 투명도를 패널에서 고르면 그은 띠의 불투명도가 그 값이다", async ({ page, vault }) => {
    await pastedNote(page, "형광 투명도");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "h");
    const transparency = page.locator(".image-tool-panel").getByRole("slider", { name: "투명도" });
    await expect(transparency).toHaveValue("4");
    await transparency.fill("1");
    await drag(page, box, [0.2, 0.5], [0.8, 0.5]);
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.map((element) => [element.customData?.devnote, (element as SavedElement & { opacity?: number }).opacity])).toEqual([["highlight", 80]]);
  });

  test("스포트라이트는 그린 상자 밖의 사진만 희뿌옇게 하고, 상자 안은 원래 색이다", async ({ page, vault }) => {
    await pastedNote(page, "스포트라이트");
    await openImageEditor(page);
    const box = await imageBox(page, [400, 200]);
    await clickTool(page, "s");
    await drag(page, box, [0.4, 0.4], [0.6, 0.6]);
    await expect(page.locator(".image-tool-panel").getByRole("slider", { name: "희미하게" })).toHaveValue("3");
    await leave(page);
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.map((element) => element.customData?.devnote)).toEqual(["spotlight"]);
    const pixel = (x: number, y: number) =>
      page.evaluate(
        async ([imageId, px, py]) => {
          const blob = await (await fetch(`devnote-asset://${imageId}/composite.png?check=${Date.now()}`)).blob();
          const bitmap = await createImageBitmap(blob);
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext("2d")!;
          context.drawImage(bitmap, 0, 0);
          return Array.from(context.getImageData(px as number, py as number, 1, 1).data.slice(0, 3));
        },
        [folder, x, y] as const,
      );
    const original = await pixel(200, 100);
    // 바깥은 흰색이 섞여 밝아진다
    await expect.poll(async () => (await pixel(5, 5)).reduce((sum, value) => sum + value, 0)).toBeGreaterThan(original.reduce((sum, value) => sum + value, 0) + 150);
    expect(await pixel(200, 100)).toEqual(original);
  });

  test("이미지에 마우스를 올려 편집 버튼으로도 연다", async ({ page }) => {
    await pastedNote(page, "버튼");
    await editorBody(page).locator("figure img").hover();
    await page.getByRole("button", { name: "편집" }).click();
    // 엔진이 뜨고 편집 화면에 초점이 와야 키를 받는다(openImageEditor 와 같다)
    await expect(page.getByRole("dialog", { name: "이미지 편집" })).toBeFocused();
    // 편집기가 열린 채 앱을 닫으면 종료할지 묻는다. 닫고 끝낸다
    await leave(page);
  });

  test("좁은 창에서도 엔진 자체 도구 막대는 보이지 않고 앱 도구 막대만 보인다", async ({ page }) => {
    await pastedNote(page, "좁은 창");
    await openImageEditor(page);
    // 시험 창(1024)에서는 캔버스 칸이 약 730px 보다 좁아 엔진이 작은 화면 배치로 그린다
    await expect(page.locator(".image-stage .excalidraw")).toHaveClass(/excalidraw--mobile/);
    await expect(page.locator(".image-stage .ToolIcon").filter({ visible: true })).toHaveCount(0);
    await expect(page.locator(".image-stage .Island").filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "이미지 편집" }).getByRole("button", { name: "사각형 (R)" })).toBeVisible();
    await leave(page);
  });
});
