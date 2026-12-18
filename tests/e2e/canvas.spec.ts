import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { editorBody, expect, openNote, seed, test } from "./app.js";
import { clickTool, click, drag, groupingOffered, imageBox, imageEditorDialog, leave, openImageEditor, settled } from "./image-editor-kit.js";

interface SavedElement {
  readonly id: string;
  readonly type: string;
  readonly groupIds?: readonly string[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly text?: string;
  readonly containerId?: string | null;
  readonly points?: number[][];
  readonly startBinding?: { elementId: string } | null;
  readonly endBinding?: { elementId: string } | null;
  readonly fileId?: string;
  readonly strokeColor?: string;
  readonly angle?: number;
  readonly scale?: number[];
  readonly customData?: { readonly connector?: string; readonly sides?: (string | null)[]; readonly curve?: number[][]; readonly bends?: unknown[]; readonly pictureSource?: string; readonly removalMarks?: number[][] };
}

const canvasFolder = async (vault: string): Promise<string> => {
  const [folder] = (await readdir(join(vault, "assets"))).filter((name) => name.startsWith("img_"));
  if (folder === undefined) throw new Error("이미지 폴더가 없다");
  return folder;
};

async function savedScene(vault: string, folder: string): Promise<{ canvas?: boolean; crop: { x: number; y: number; w: number; h: number } | null; elements: SavedElement[] }> {
  return JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8"));
}

/** 연회색 바탕(400×300) 가운데에 파란 원을 그린 PNG */
async function circlePicture(page: Page): Promise<Buffer> {
  const data = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(400, 300);
    const context = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
    context.fillStyle = "#f4f4f4";
    context.fillRect(0, 0, 400, 300);
    context.fillStyle = "#1e6fd9";
    context.beginPath();
    context.arc(200, 150, 100, 0, Math.PI * 2);
    context.fill();
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
    return Array.from(bytes);
  });
  return Buffer.from(data);
}

/** 새 노트에서 / 메뉴로 캔버스를 넣는다. 편집기가 바로 열린다 */
async function insertCanvas(page: Page, title: string): Promise<void> {
  await seed(page, `await v.createNote('', '${title}');`);
  await openNote(page, title);
  await editorBody(page).click();
  await page.keyboard.type("/캔버스");
  await page.keyboard.press("Enter");
  await page.locator(".image-stage .excalidraw canvas").first().waitFor();
  await expect(await imageEditorDialog(page)).toBeFocused();
}

test.describe("캔버스", () => {
  test("/ 메뉴의 캔버스는 1600×900 흰 캔버스를 넣고 편집기를 연다. 패널의 캔버스 칸에서 크기를 치고, 내용에 맞추고, 배경색을 고른다", async ({ page, vault }) => {
    await insertCanvas(page, "빈 캔버스");
    const editor = await imageEditorDialog(page);
    const panel = editor.getByRole("complementary");
    await expect(panel.getByRole("heading", { name: "캔버스" })).toBeVisible();
    await expect(editor.locator(".image-zoom-size")).toHaveText("1600 × 900");
    // 스포트라이트는 사진에만 있다(막대에도 단축키에도 없다)
    await expect(editor.getByRole("button", { name: "스포트라이트 (S)" })).toHaveCount(0);
    const box = await imageBox(page, [1600, 900]);

    await panel.getByLabel("가로").fill("1200");
    await panel.getByLabel("가로").press("Enter");
    await panel.getByLabel("세로").fill("600");
    await panel.getByLabel("세로").press("Tab");
    await expect(editor.locator(".image-zoom-size")).toHaveText("1200 × 600");
    await panel.getByRole("radiogroup", { name: "캔버스 배경" }).getByRole("radio").nth(21).click();

    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.3, 0.3]);
    await clickTool(page, "v");
    await click(page, box, [0.6, 0.8]);
    await panel.getByRole("button", { name: "내용에 맞추기" }).click();
    const fitted = (await editor.locator(".image-zoom-size").textContent()) ?? "";
    const [width = 0, height = 0] = fitted.split("×").map((part) => Number(part.trim()));
    // 사각형(320×180) 둘레에 여백이 붙는다
    expect(width).toBeGreaterThan(320);
    expect(width).toBeLessThan(600);
    expect(height).toBeGreaterThan(180);
    expect(height).toBeLessThan(450);
    await leave(page);

    const folder = await canvasFolder(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).canvas, { timeout: 6000 }).toBe(true);
    const pngSize = async (): Promise<number[]> => {
      const png = await readFile(join(vault, "assets", folder, "composite.png"));
      return [png.readUInt32BE(16), png.readUInt32BE(20)];
    };
    await expect.poll(pngSize, { timeout: 6000 }).toEqual([width, height]);
    // 고른 배경색(흰색이 아닌 연한 색)이 저장된다
    const background = (await savedScene(vault, folder) as { background?: string }).background ?? "";
    expect(background).toMatch(/^#[0-9a-f]{6}$/);

    // 다시 열어도 캔버스 전체가 배경색이다(흰 원본이 드러나지 않는다)
    await openImageEditor(page);
    const reopened = await imageBox(page, [width, height]);
    const shot = Array.from(await page.screenshot({ clip: { x: reopened.x + 4, y: reopened.y + 4, width: 1, height: 1 } }));
    const corner = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/png" }));
      const context = new OffscreenCanvas(1, 1).getContext("2d") as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }, shot);
    const expected = [1, 3, 5].map((start) => Number.parseInt(background.slice(start, start + 2), 16));
    corner.forEach((value, index) => expect(Math.abs(value - (expected[index] ?? 0))).toBeLessThan(6));
    await leave(page);
  });

  test("배경색 바꾸기를 Ctrl+Z 로 무르고 다시 실행한다. 도형과 섞여도 차례대로이고, 닫았다 다시 열어도 무른다", async ({ page, vault }) => {
    await insertCanvas(page, "배경 되돌리기");
    const colors = (await imageEditorDialog(page)).getByRole("radiogroup", { name: "캔버스 배경" }).getByRole("radio");
    const picked = colors.nth(21);
    await expect(picked).toHaveAttribute("aria-checked", "false");
    await picked.click();
    await expect(picked).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(picked).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(picked).toHaveAttribute("aria-checked", "true");

    // 도형을 그린 뒤에는 도형부터 물러난다
    await clickTool(page, "r");
    await drag(page, await imageBox(page, [1600, 900]), [0.1, 0.1], [0.3, 0.3]);
    await page.keyboard.press("ControlOrMeta+z");
    await clickTool(page, "v");
    await expect(picked).toHaveAttribute("aria-checked", "true");
    await leave(page);

    const folder = await canvasFolder(vault);
    const background = async () => ((await savedScene(vault, folder)) as { background?: string }).background;
    await expect.poll(background, { timeout: 6000 }).toMatch(/^#[0-9a-f]{6}$/);
    expect((await savedScene(vault, folder)).elements).toHaveLength(0);

    await openImageEditor(page);
    await expect(picked).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(picked).toHaveAttribute("aria-checked", "false");
    await leave(page);
    await expect.poll(background, { timeout: 6000 }).toBeUndefined();
  });

  test("도형에 붙여 그린 화살표는 도형을 옮기면 따라온다. 마름모를 그리고 두 번 눌러 안에 글자를 쓴다", async ({ page, vault }) => {
    await insertCanvas(page, "연결선");
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.4], [0.25, 0.6]);
    await clickTool(page, "d");
    await drag(page, box, [0.6, 0.4], [0.75, 0.6]);
    await clickTool(page, "a");
    await drag(page, box, [0.245, 0.5], [0.605, 0.5]);

    await clickTool(page, "v");
    // 채우지 않은 도형은 테두리를 잡아야 끌린다. 마름모 위 꼭짓점을 잡아 아래로 옮긴다
    await drag(page, box, [0.675, 0.4], [0.675, 0.7]);
    await click(page, box, [0.175, 0.4]);
    await page.mouse.dblclick(box.x + box.width * 0.175, box.y + box.height * 0.4);
    await settled(page);
    await page.keyboard.type("Decoder");
    await leave(page);

    const folder = await canvasFolder(vault);
    const elements = async (): Promise<SavedElement[]> => (await savedScene(vault, folder)).elements;
    await expect.poll(async () => (await elements()).some((element) => element.text === "Decoder"), { timeout: 6000 }).toBe(true);
    const all = await elements();
    const rect = all.find((element) => element.type === "rectangle");
    const diamond = all.find((element) => element.type === "diamond");
    const arrow = all.find((element) => element.type === "arrow");
    expect(all.find((element) => element.text === "Decoder")?.containerId).toBe(rect?.id);
    expect(arrow?.startBinding?.elementId).toBe(rect?.id);
    expect(arrow?.endBinding?.elementId).toBe(diamond?.id);
    // 화살표 끝이 옮긴 마름모 높이에 있다
    const last = arrow?.points?.at(-1) ?? [0, 0];
    const endY = (arrow?.y ?? 0) + (last[1] ?? 0);
    expect(endY).toBeGreaterThan(diamond?.y ?? 0);
    expect(endY).toBeLessThan((diamond?.y ?? 0) + (diamond?.height ?? 0));
  });

  test("곡선 끝 손잡이를 다른 도형으로 끌어 놓으면 그 도형에 붙는다", async ({ page, vault }) => {
    await insertCanvas(page, "곡선 끝");
    const editor = await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.2], [0.25, 0.4]);
    await drag(page, box, [0.6, 0.6], [0.75, 0.8]);
    await drag(page, box, [0.6, 0.1], [0.75, 0.3]);
    await clickTool(page, "a");
    await editor.getByRole("radio", { name: "곡선" }).click();
    await drag(page, box, [0.245, 0.3], [0.605, 0.7]);
    const end = page.locator(".image-curve-end").nth(1);
    const at = await end.boundingBox();
    if (at === null) throw new Error("끝 손잡이가 없다");
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.675, box.y + box.height * 0.2, { steps: 8 });
    await page.mouse.up();
    await settled(page);
    await leave(page);

    const folder = await canvasFolder(vault);
    const arrow = async (): Promise<SavedElement | undefined> => (await savedScene(vault, folder)).elements.find((element) => element.type === "arrow");
    const rects = async (): Promise<SavedElement[]> => (await savedScene(vault, folder)).elements.filter((element) => element.type === "rectangle");
    await expect.poll(async () => (await arrow())?.endBinding?.elementId, { timeout: 6000 }).toBe((await rects())[2]?.id);
    expect((await arrow())?.startBinding?.elementId).toBe((await rects())[0]?.id);
  });

  test("연결선을 두 번 누르면 선 위에 글자를 쓴다. 곡선은 노란 조절점 위에서 두 번 눌러도 되고, 누르기만 하면 모양이 그대로다", async ({ page, vault }) => {
    await insertCanvas(page, "선 글자");
    const editor = await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.25, 0.3]);
    await drag(page, box, [0.6, 0.1], [0.75, 0.3]);
    await drag(page, box, [0.1, 0.6], [0.25, 0.8]);
    await drag(page, box, [0.6, 0.6], [0.75, 0.8]);
    await clickTool(page, "a");
    // 직선: 위의 두 도형 사이
    await drag(page, box, [0.245, 0.2], [0.605, 0.2]);
    // 곡선: 아래 왼쪽 도형에서 위 오른쪽 도형으로. 도구를 다시 골라 방금 그린 직선이 바뀌지 않게 한다
    await clickTool(page, "a");
    await editor.getByRole("radio", { name: "곡선" }).click();
    await drag(page, box, [0.245, 0.7], [0.605, 0.25]);
    const handle = await editor.getByRole("slider", { name: "곡선 조절점" }).boundingBox();
    if (handle === null) throw new Error("조절점이 없다");
    const center = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
    await page.mouse.dblclick(center.x, center.y);
    await settled(page);
    await page.keyboard.type("PCM");
    await page.keyboard.press("Escape");
    await settled(page);

    await clickTool(page, "v");
    await click(page, box, [0.42, 0.2]);
    await page.mouse.dblclick(box.x + box.width * 0.42, box.y + box.height * 0.2);
    await settled(page);
    await page.keyboard.type("I2S");
    await leave(page);

    const folder = await canvasFolder(vault);
    type Saved = SavedElement & { customData?: { connector?: string; curve?: number[][] } };
    const elements = async (): Promise<Saved[]> => (await savedScene(vault, folder)).elements as Saved[];
    await expect.poll(async () => (await elements()).filter((element) => element.text === "PCM" || element.text === "I2S").length, { timeout: 6000 }).toBe(2);
    const all = await elements();
    const arrows = all.filter((element) => element.type === "arrow");
    const curved = arrows.find((element) => element.customData?.connector === "curved");
    const straight = arrows.find((element) => element.customData?.connector === "straight");
    expect(all.find((element) => element.text === "PCM")?.containerId).toBe(curved?.id);
    expect(all.find((element) => element.text === "I2S")?.containerId).toBe(straight?.id);
    // 조절점을 누르기만 했으니 점을 정하지 않은 자동 곡선 그대로다
    expect(curved?.customData?.curve ?? []).toEqual([]);
  });

  test("캔버스에서 도형·연결선을 그린 뒤 바로 글자를 치면 그 안에 들어간다. 있던 글자는 친 글자로 바뀐다. 글자 색은 선 색과 따로 고른다", async ({ page, vault }) => {
    await insertCanvas(page, "바로 치기");
    const editor = await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.4], [0.25, 0.6]);
    await page.keyboard.type("Mic");
    // Esc 두 번: 글쓰기를 마치고 선택을 푼다. 캔버스에서 도형을 고른 채 친 글자는 도구 키가 아니라 글이다
    await page.keyboard.press("Escape");
    await settled(page);
    await page.keyboard.press("Escape");
    await settled(page);
    await clickTool(page, "r");
    await drag(page, box, [0.6, 0.4], [0.75, 0.6]);
    await page.keyboard.type("Old");
    await page.keyboard.press("Escape");
    await settled(page);
    // 고른 채 다시 치면 바뀐다
    await page.keyboard.type("Codec");
    await page.keyboard.press("Escape");
    await settled(page);
    await editor.getByRole("radiogroup", { name: "글자 색" }).getByRole("radio", { name: "파랑" }).click();
    await settled(page);
    await page.keyboard.press("Escape");
    await settled(page);
    await clickTool(page, "a");
    await drag(page, box, [0.245, 0.5], [0.605, 0.5]);
    await page.keyboard.type("analog");
    await leave(page);

    const folder = await canvasFolder(vault);
    const elements = async (): Promise<SavedElement[]> => (await savedScene(vault, folder)).elements;
    await expect.poll(async () => (await elements()).filter((element) => element.type === "text").map((element) => element.text).sort(), { timeout: 6000 }).toEqual(["Codec", "Mic", "analog"]);
    const all = await elements();
    const arrow = all.find((element) => element.type === "arrow");
    expect(all.find((element) => element.text === "analog")?.containerId).toBe(arrow?.id);
    // 글자만 파랑이 되고 도형 테두리는 그대로다
    const codec = all.find((element) => element.text === "Codec");
    const codecBox = all.find((element) => element.id === codec?.containerId);
    expect(codec?.strokeColor).toBe("#1c7ed6");
    expect(codecBox?.strokeColor).not.toBe("#1c7ed6");
  });

  test("선은 누른 자리의 연결점에 붙는다. 꺾인 선은 가운데 마디의 노란 점을 끌어 그 마디를 통째로 옮기고, 도형을 옮겨도 그 자리를 지킨다. 직선은 양 끝 손잡이만 있다", async ({ page, vault }) => {
    await insertCanvas(page, "꺾인 선");
    const editor = await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.25, 0.3]);
    await clickTool(page, "d");
    await drag(page, box, [0.6, 0.6], [0.75, 0.8]);
    await clickTool(page, "a");
    await editor.getByRole("radio", { name: "꺾인 선" }).click();
    // 사각형 오른쪽 → 마름모 왼쪽 꼭짓점: 세로 마디 하나가 가운데에 있다
    await drag(page, box, [0.25, 0.2], [0.6, 0.7]);
    const segment = editor.getByRole("slider", { name: "꺾인 선 마디" });
    await expect(segment).toHaveCount(1);
    const at = await segment.boundingBox();
    if (at === null) throw new Error("마디 점이 없다");
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 - box.width * 0.1, at.y + at.height / 2 + 30, { steps: 6 });
    await page.mouse.up();
    await settled(page);
    await clickTool(page, "v");
    // 마름모를 아래로 옮긴다
    await drag(page, box, [0.675, 0.6], [0.675, 0.7]);

    await clickTool(page, "a");
    await editor.getByRole("radio", { name: "직선" }).click();
    await drag(page, box, [0.1, 0.9], [0.4, 0.9]);
    await expect(editor.locator(".image-curve-end")).toHaveCount(2);
    await expect(editor.locator(".image-curve-handle")).toHaveCount(0);
    await leave(page);

    const folder = await canvasFolder(vault);
    const elbow = async () => (await savedScene(vault, folder)).elements.find((element) => element.customData?.connector === "elbow");
    await expect.poll(async () => (await elbow())?.customData?.sides, { timeout: 6000 }).toEqual(["right", "left"]);
    const saved = await elbow();
    const points = (saved?.points ?? []).map(([x = 0, y = 0]) => [(saved?.x ?? 0) + x, (saved?.y ?? 0) + y]);
    // 세로 마디는 왼쪽(캔버스 가로 0.425 → 0.325 근처)으로 옮겨졌고 위아래로는 움직이지 않았다
    expect(points).toHaveLength(4);
    expect(points[1]?.[0]).toBeLessThan(1600 * 0.36);
    expect(points[1]?.[0]).toBe(points[2]?.[0]);
    // 끝은 옮긴 마름모의 왼쪽 꼭짓점(세로 0.75)에 그대로 붙어 있다
    expect(points[3]?.[1] ?? 0).toBeGreaterThan(900 * 0.72);
  });
  test("그림을 넣고 배경 지우기에서 남은 바탕을 누르면 지우고 지운 곳을 누르면 되살리며, Ctrl+Z 로 물린 뒤 적용한다. 자르기는 Esc 로 물린다. 저장하면 그림 파일과 합성 그림에 남는다", async ({ page, vault }) => {
    await insertCanvas(page, "그림 넣기");
    const editor = await imageEditorDialog(page);
    const panel = editor.getByRole("complementary");
    await editor.locator('input[type="file"]').setInputFiles({ name: "circle.png", mimeType: "image/png", buffer: await circlePicture(page) });
    await expect(panel.getByRole("heading", { name: "그림" })).toBeVisible();
    const box = await imageBox(page, [1600, 900]);
    await panel.getByRole("button", { name: "배경 지우기" }).click();
    await expect(panel.getByRole("slider", { name: "지울 범위" })).toBeVisible();
    // 가운데 원을 눌러 지웠다가 Ctrl+Z 로 물리고, 이미 지워진 구석을 눌러 되살린다.
    // 지운 자리는 캔버스 바탕(흰색)이 보일 때로 본다. 새 그림을 읽는 사이 잠깐 비는 화면은 지운 것이 아니다
    const centerColor = (): Promise<"blue" | "white" | "other"> =>
      page.evaluate(({ x, y }) => {
        const canvas = document.querySelector(".image-stage canvas.static") as HTMLCanvasElement;
        const rect = canvas.getBoundingClientRect();
        const scale = canvas.width / rect.width;
        const [r = 0, g = 0, b = 0] = (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData((x - rect.left) * scale, (y - rect.top) * scale, 1, 1).data;
        if (b > 150 && r < 100) return "blue";
        return r > 240 && g > 240 && b > 240 ? "white" : "other";
      }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await expect.poll(centerColor).toBe("blue");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(centerColor).toBe("white");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(centerColor).toBe("blue");
    await page.mouse.click(box.x + (box.width * 610) / 1600, box.y + (box.height * 310) / 900);
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("slider", { name: "지울 범위" })).toBeHidden();
    await panel.getByRole("button", { name: "자르기" }).click();
    await expect(panel.getByRole("button", { name: /적용/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel.getByRole("button", { name: "자르기" })).toBeVisible();
    await leave(page);

    const folder = await canvasFolder(vault);
    const picture = async (): Promise<SavedElement | undefined> => (await savedScene(vault, folder)).elements.find((element) => element.type === "image");
    await expect.poll(async () => (await picture())?.customData?.pictureSource, { timeout: 6000 }).toBeTruthy();
    const saved = await picture();
    // 지우기는 물렸고 남기기 하나만 남는다
    await expect.poll(async () => (await picture())?.customData?.removalMarks?.map((mark) => mark[2]), { timeout: 6000 }).toEqual([1]);
    // 배경을 지운 그림과 지우기 전 그림을 모두 이미지 폴더에 쓴다
    const names = await readdir(join(vault, "assets", folder));
    expect(names).toEqual(expect.arrayContaining([`picture-${saved?.fileId}.png`, `picture-${saved?.customData?.pictureSource}.png`]));
    // 400×300 그림이 1600×900 캔버스 가운데에 놓인다: 가운데는 원(파랑, 지우기를 물렸다)
    const png = Array.from(await readFile(join(vault, "assets", folder, "composite.png")));
    const colors = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/png" }));
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d") as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      const at = (x: number, y: number): number[] => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3));
      return { center: at(800, 450), corner: at(610, 310) };
    }, png);
    expect(colors.center).toEqual([30, 111, 217]);
    // 구석은 남기기로 되살린 그림 바탕(244)
    expect(colors.corner).toEqual([244, 244, 244]);
  });

  test("그림을 패널 단추로 돌리고 뒤집는다. 돌린 그림의 보이는 변에 연결선이 붙고 그림을 옮기면 따라온다", async ({ page, vault }) => {
    await insertCanvas(page, "그림 연결");
    const editor = await imageEditorDialog(page);
    const panel = editor.getByRole("complementary");
    await editor.locator('input[type="file"]').setInputFiles({ name: "circle.png", mimeType: "image/png", buffer: await circlePicture(page) });
    await expect(panel.getByRole("heading", { name: "그림" })).toBeVisible();
    // 400×300 그림이 가운데(600~1000, 300~600)에 놓인다. 오른쪽으로 두 번, 왼쪽으로 한 번 돌리면 90° 돌아 650~950, 250~650 에 보인다
    await panel.getByRole("button", { name: "오른쪽으로 90° 회전" }).click();
    await panel.getByRole("button", { name: "오른쪽으로 90° 회전" }).click();
    await panel.getByRole("button", { name: "왼쪽으로 90° 회전" }).click();
    await panel.getByRole("button", { name: "좌우 대칭" }).click();
    await settled(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.25, 0.3]);
    await clickTool(page, "a");
    await editor.getByRole("radio", { name: "직선" }).click();
    // 사각형 오른쪽 가운데 → 그림의 보이는 왼쪽 변 가운데
    await drag(page, box, [0.25, 0.2], [650 / 1600, 0.5]);
    await clickTool(page, "v");
    // 그림을 아래로 180 옮긴다
    await drag(page, box, [0.5, 0.45], [0.5, 0.65]);
    await leave(page);

    const folder = await canvasFolder(vault);
    const scene = async () => (await savedScene(vault, folder)).elements;
    await expect.poll(async () => (await scene()).find((element) => element.customData?.connector === "straight")?.endBinding?.elementId, { timeout: 6000 }).toBeTruthy();
    const elements = await scene();
    const picture = elements.find((element) => element.type === "image");
    const arrow = elements.find((element) => element.customData?.connector === "straight");
    expect(arrow?.endBinding?.elementId).toBe(picture?.id);
    // 90° 돌린 뒤 좌우 대칭: 화면 기준으로 뒤집혀 각도는 270° 가 된다
    expect(picture?.angle).toBeCloseTo((Math.PI * 3) / 2, 5);
    expect(picture?.scale).toEqual([-1, 1]);
    // 선 끝은 옮긴 그림의 보이는 왼쪽 변 가운데(650, 630) 바로 바깥이다
    const [endX = 0, endY = 0] = arrow?.points?.at(-1) ?? [];
    const end = [(arrow?.x ?? 0) + endX, (arrow?.y ?? 0) + endY];
    const left = (picture?.x ?? 0) + (picture?.width ?? 0) / 2 - (picture?.height ?? 0) / 2;
    const middle = (picture?.y ?? 0) + (picture?.height ?? 0) / 2;
    expect(middle).toBeGreaterThan(560);
    expect(Math.abs((end[0] ?? 0) - left)).toBeLessThan(12);
    expect(Math.abs((end[1] ?? 0) - middle)).toBeLessThan(2);
  });

  test("PPT 처럼 복사한다: Ctrl 끌기는 사본을 놓고, Ctrl+Shift 끌기는 줄을 맞추고, Ctrl+C·V 는 원본 옆에 비껴 붙인다. 그림 파일도 붙여 넣는다", async ({ page, vault }) => {
    await insertCanvas(page, "복사");
    const editor = await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.2, 0.2]);
    await clickTool(page, "v");
    // 윗변의 손잡이(모서리·가운데)를 피한 자리를 잡는다. 손잡이를 끌면 크기가 바뀐다
    const from = { x: box.x + box.width * 0.13, y: box.y + box.height * 0.1 };
    const copyDrag = async (keys: string[], dx: number, dy: number): Promise<void> => {
      await page.mouse.click(from.x, from.y);
      for (const key of keys) await page.keyboard.down(key);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let step = 1; step <= 8; step += 1) await page.mouse.move(from.x + (dx * step) / 8, from.y + (dy * step) / 8);
      await page.mouse.up();
      for (const key of [...keys].reverse()) await page.keyboard.up(key);
    };
    // macOS 는 Cmd 로 끈다(Control+누르기는 우클릭이다)
    await copyDrag(["ControlOrMeta"], 0, box.height * 0.4);
    await copyDrag(["ControlOrMeta", "Shift"], box.width * 0.4, box.height * 0.05);
    await page.mouse.click(from.x, from.y);
    await page.keyboard.press("ControlOrMeta+c");
    // 엔진은 클립보드에 비동기로 쓴다. 다 쓰기 전에 붙이면 빈 클립보드를 읽는다
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("excalidraw/clipboard");
    await page.keyboard.press("ControlOrMeta+v");
    await page.keyboard.press("ControlOrMeta+v");
    // 그림 파일 붙여넣기
    const png = Array.from(await circlePicture(page));
    await page.evaluate((bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "circle.png", { type: "image/png" }));
      (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, png);
    await expect(editor.getByRole("complementary").getByRole("heading", { name: "그림" })).toBeVisible();
    await leave(page);

    const folder = await canvasFolder(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.length, { timeout: 6000 }).toBe(6);
    const elements = (await savedScene(vault, folder)).elements;
    const rects = elements.filter((element) => element.type === "rectangle").map((element) => [Math.round(element.x), Math.round(element.y)]);
    const [ox = 0, oy = 0] = rects[0] ?? [];
    // 원본은 제자리, Ctrl 끌기 사본은 아래, Ctrl+Shift 끌기 사본은 같은 줄 오른쪽
    expect(rects).toContainEqual([ox, oy]);
    expect(rects.some(([x = 0, y = 0]) => Math.abs(x - ox) < 2 && y - oy > 300)).toBe(true);
    expect(rects.some(([x = 0, y = 0]) => y === oy && x - ox > 500)).toBe(true);
    // 붙인 사본 둘은 원본에서 오른쪽 아래로 한 칸·두 칸 비껴 있다
    const pasted = rects.filter(([x = 0, y = 0]) => x > ox && x - ox < 200 && y > oy && y - oy < 200).map(([x = 0]) => x - ox).sort((a, b) => a - b);
    expect(pasted).toHaveLength(2);
    // 좌표를 반올림해 견주므로 1 픽셀은 봐준다
    expect(Math.abs((pasted[1] ?? 0) - 2 * (pasted[0] ?? 0))).toBeLessThanOrEqual(2);
    expect(elements.filter((element) => element.type === "image")).toHaveLength(1);
  });

  test("앞뒤 순서: 우클릭 메뉴와 PPT 단축키로 바꾸고, 맨 뒤로 보내도 캔버스 바탕 위에 남는다", async ({ page, vault }) => {
    await insertCanvas(page, "순서");
    await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.4, 0.4]);
    await clickTool(page, "r");
    await drag(page, box, [0.3, 0.3], [0.6, 0.6]);
    await clickTool(page, "v");
    // 뒤에 그린 사각형의 윗변을 우클릭해 맨 뒤로 보낸다
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3, { button: "right" });
    await page.getByRole("menuitem", { name: "맨 뒤로 보내기" }).click();
    const order = async (): Promise<number[]> => (await savedScene(vault, await canvasFolder(vault))).elements.filter((element) => element.type === "rectangle").map((element) => Math.round(element.x));
    // 단축키: 맨 앞으로, 다시 한 칸 뒤로
    await page.keyboard.press("ControlOrMeta+Shift+BracketRight");
    await page.keyboard.press("ControlOrMeta+BracketLeft");
    await leave(page);
    await expect.poll(async () => (await order()).length, { timeout: 6000 }).toBe(2);
    const [first = 0, second = 0] = await order();
    // 뒤로 보낸 사각형(오른쪽 아래, x 가 큰 것)이 아래(앞 자리)다
    expect(first).toBeGreaterThan(second);
  });
  test("PPT 처럼 묶는다: Ctrl+클릭으로 고른 것을 더하고 빼며, 우클릭 [묶기]로 묶은 것은 함께 옮겨지고 Ctrl+Shift+G 로 푼다", async ({ page, vault }) => {
    await insertCanvas(page, "묶기");
    const editor = await imageEditorDialog(page);
    const heading = editor.getByRole("complementary").getByRole("heading");
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.1, 0.1], [0.3, 0.3]);
    await clickTool(page, "r");
    await drag(page, box, [0.5, 0.1], [0.7, 0.3]);
    await clickTool(page, "v");
    const at = (x: number, y: number): { x: number; y: number } => ({ x: box.x + box.width * x, y: box.y + box.height * y });
    const ctrlClick = async (point: { x: number; y: number }): Promise<void> => {
      await page.keyboard.down("ControlOrMeta");
      await page.mouse.click(point.x, point.y);
      await page.keyboard.up("ControlOrMeta");
    };
    // 윗변의 손잡이를 피한 자리
    const first = at(0.17, 0.1);
    const second = at(0.57, 0.1);
    await page.mouse.click(first.x, first.y);
    expect(await groupingOffered(page, first)).toEqual([]);
    await ctrlClick(second);
    await expect(heading).toContainText("외 1개");
    expect(await groupingOffered(page, second)).toEqual(["묶기"]);
    await ctrlClick(second);
    await expect(heading).not.toContainText("외 1개");
    await ctrlClick(second);
    await expect(heading).toContainText("외 1개");
    await page.mouse.click(second.x, second.y, { button: "right" });
    await page.getByRole("menuitem", { name: "묶기" }).click();
    expect(await groupingOffered(page, second)).toEqual(["풀기"]);

    // 빈 곳을 눌러 풀고 한쪽만 눌러도 묶음 전체가 골라져 함께 옮겨진다
    await page.mouse.click(at(0.9, 0.8).x, at(0.9, 0.8).y);
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (let step = 1; step <= 8; step += 1) await page.mouse.move(first.x, first.y + (box.height * 0.4 * step) / 8);
    await page.mouse.up();
    await expect(heading).toContainText("외 1개");

    const moved = at(0.17, 0.5);
    await page.keyboard.press("ControlOrMeta+Shift+G");
    expect(await groupingOffered(page, moved)).toEqual(["묶기"]);
    await page.keyboard.press("ControlOrMeta+G");
    expect(await groupingOffered(page, moved)).toEqual(["풀기"]);
    await leave(page);

    const folder = await canvasFolder(vault);
    await expect.poll(async () => (await savedScene(vault, folder)).elements.filter((element) => element.type === "rectangle").length, { timeout: 6000 }).toBe(2);
    const rects = (await savedScene(vault, folder)).elements.filter((element) => element.type === "rectangle");
    const [groupA, groupB] = rects.map((element) => element.groupIds ?? []);
    expect(groupA).toHaveLength(1);
    expect(groupB).toEqual(groupA);
    // 둘 다 아래로 옮겨졌다(그린 자리 y = 900 × 0.1)
    for (const rect of rects) expect(rect.y).toBeGreaterThan(300);
  });

  test("묶으면 PPT 처럼 아래 있던 것이 맨 위 개체 자리로 올라와 붙고, 다른 개체는 묶음을 한 칸으로 건너뛴다. 개체 목록에서 묶음은 한 줄이다", async ({ page, vault }) => {
    await insertCanvas(page, "묶음 순서");
    const editor = await imageEditorDialog(page);
    const heading = editor.getByRole("complementary").getByRole("heading");
    const box = await imageBox(page, [1600, 900]);
    const lefts = [0.05, 0.3, 0.55, 0.8];
    for (const left of lefts) {
      await clickTool(page, "r");
      await drag(page, box, [left, 0.1], [left + 0.15, 0.3]);
    }
    await clickTool(page, "v");
    // 윗변의 손잡이를 피한 자리
    const edge = (left: number): { x: number; y: number } => ({ x: box.x + box.width * (left + 0.05), y: box.y + box.height * 0.1 });
    const [a = 0, , c = 0, d = 0] = lefts;
    await page.mouse.click(edge(a).x, edge(a).y);
    await page.keyboard.down("Shift");
    await page.mouse.click(edge(c).x, edge(c).y);
    await page.keyboard.up("Shift");
    await expect(heading).toContainText("외 1개");
    await page.keyboard.press("ControlOrMeta+G");
    await page.mouse.click(edge(d).x, edge(d).y);
    await expect(heading).not.toContainText("외");
    await page.keyboard.press("ControlOrMeta+BracketLeft");
    // 개체 목록에서 묶음은 한 줄이고, 누르면 묶음째 골라진다
    await editor.getByRole("button", { name: "개체", exact: true }).click();
    const list = editor.getByRole("listbox", { name: "개체" });
    await expect(list.getByRole("option")).toHaveText(["묶음 (2개)", "사각형", "사각형"]);
    await list.getByRole("option", { name: "묶음 (2개)" }).click();
    await expect(heading).toContainText("외 1개");
    await leave(page);
    // 아래부터 그린 순서. 왼쪽부터 A·B·C·D 라 x 의 순위가 곧 이름이다
    const order = async (): Promise<number[]> => {
      const xs = (await savedScene(vault, await canvasFolder(vault))).elements.filter((element) => element.type === "rectangle").map((element) => element.x);
      const sorted = [...xs].sort((left, right) => left - right);
      return xs.map((x) => sorted.indexOf(x));
    };
    // 아래부터 B · D · A · C: A·C 묶음이 C 자리로 모였고, D 가 묶음을 한 번에 건너뛰었다
    await expect.poll(order, { timeout: 6000 }).toEqual([1, 3, 0, 2]);
  });

  test("PPT 처럼 고른 도형의 테두리를 끌면 옮겨지고, 변 가운데 손잡이를 끌면 그 변만 늘어난다", async ({ page, vault }) => {
    await insertCanvas(page, "테두리");
    await imageEditorDialog(page);
    const box = await imageBox(page, [1600, 900]);
    await clickTool(page, "r");
    await drag(page, box, [0.2, 0.2], [0.5, 0.5]);
    await clickTool(page, "v");
    const scale = box.width / 1600;
    const pull = async (from: { x: number; y: number }, dx: number, dy: number): Promise<void> => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let step = 1; step <= 6; step += 1) await page.mouse.move(from.x + (dx * step) / 6, from.y + (dy * step) / 6);
      await page.mouse.up();
    };
    // 윗변의 1/4 자리를 잡고 끈다: 옮기기
    await page.mouse.click(box.x + box.width * 0.275, box.y + box.height * 0.2);
    await pull({ x: box.x + box.width * 0.275, y: box.y + box.height * 0.2 }, 100 * scale, 100 * scale);
    // 윗변 가운데 손잡이(테두리 조금 위)를 위로 끈다: 높이만 늘어난다
    await pull({ x: box.x + box.width * 0.4125, y: box.y + box.height * 0.2 + 100 * scale - 5 }, 0, -100 * scale);
    await leave(page);

    const folder = await canvasFolder(vault);
    const rect = async (): Promise<SavedElement | undefined> => (await savedScene(vault, folder)).elements.find((element) => element.type === "rectangle");
    await expect.poll(async () => (await rect()) !== undefined, { timeout: 6000 }).toBe(true);
    const saved = await rect();
    // 처음 320,180 · 480×270 → 옮겨 420,280 → 위로 100 늘려 420,180 · 480×370 (반올림 차 2px 까지)
    const actual = [saved?.x ?? 0, saved?.y ?? 0, saved?.width ?? 0, saved?.height ?? 0];
    const expected = [420, 180, 480, 370];
    expect(actual.map((value, index) => Math.abs(value - (expected[index] ?? 0)) <= 2), JSON.stringify(actual)).toEqual([true, true, true, true]);
  });
});
