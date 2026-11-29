import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { editorBody, expect, noteFile, openNote, pasteImage, readText, seed, test } from "./app.js";

const imageFolders = async (vault: string): Promise<string[]> => (await readdir(join(vault, "assets"))).filter((name) => name.startsWith("img_"));

/** 편집 화면 캔버스 위에서 비율 좌표(0~1)로 끈다. */
async function dragOnCanvas(page: Page, from: [number, number], to: [number, number], shift = false): Promise<void> {
  const box = await page.locator(".image-overlay").boundingBox();
  if (box === null) throw new Error("캔버스가 없다");
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
  await page.mouse.up();
  if (shift) await page.keyboard.up("Shift");
}

/** 이미지를 두 번 눌러 편집 화면을 연다. 원본을 다 읽어 캔버스가 뜬 뒤에 돌아온다. */
async function openImageEditor(page: Page, nth = 0): Promise<void> {
  await editorBody(page).locator("figure img").nth(nth).dblclick();
  await page.locator(".image-overlay").waitFor();
}

async function pastedNote(page: Page, title: string): Promise<void> {
  await seed(page, `await v.createNote('', '${title}');`);
  await openNote(page, title);
  await editorBody(page).click();
  await pasteImage(page, 400, 200);
  await expect(editorBody(page).locator("figure img")).toHaveCount(1);
}

test.describe("이미지 편집", () => {
  test("더블클릭으로 열어 사각형을 그리고 Esc 로 나가면 scene.json 과 합성 결과가 바뀐다", async ({ page, vault }) => {
    await pastedNote(page, "편집");
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    await expect(editor).toBeVisible();
    await expect(editor.getByRole("button", { name: "사각형 (R)" })).toHaveAttribute("aria-pressed", "true");

    await dragOnCanvas(page, [0.2, 0.2], [0.6, 0.7]);
    await page.keyboard.press("Escape"); // 고른 표시 풀기
    await page.keyboard.press("Escape"); // 노트로
    await expect(editor).toHaveCount(0);

    const [folder = ""] = await imageFolders(vault);
    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).shapes)
      .toEqual([expect.objectContaining({ type: "rect", stroke: "#f03e3e", fill: null })]);
    const original = await readFile(join(vault, "assets", folder, "original.png"));
    const composite = await readFile(join(vault, "assets", folder, "composite.png"));
    expect(composite.equals(original)).toBe(false);
    // 노트의 이미지는 새 합성 결과를 다시 읽는다
    await expect(editorBody(page).locator("figure img")).toHaveAttribute("src", /\?v=1$/);
  });

  test("Shift 를 누르고 그은 선은 45° 단위로 고정된다", async ({ page, vault }) => {
    await pastedNote(page, "각도");
    await openImageEditor(page);
    await page.keyboard.press("l");
    await dragOnCanvas(page, [0.1, 0.5], [0.6, 0.62], true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).includes('"line"')).toBe(true);
    const [line] = JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).shapes;
    const [[x1, y1], [x2, y2]] = line.points;
    expect(Math.abs(y2 - y1)).toBeLessThan(0.5);
    expect(x2).toBeGreaterThan(x1);
  });

  test("단축키로 도구를 바꾸고, 숫자키로 색을 고르고, 고른 표시를 Delete 로 지우고 Ctrl+Z 로 되살린다", async ({ page, vault }) => {
    await pastedNote(page, "단축키");
    await openImageEditor(page);
    const editor = page.getByRole("dialog", { name: "이미지 편집" });
    await page.keyboard.press("a");
    await expect(editor.getByRole("button", { name: "화살표 (A)" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("4");
    await dragOnCanvas(page, [0.1, 0.8], [0.7, 0.3]);
    await page.keyboard.press("Delete");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Escape");
    const [folder = ""] = await imageFolders(vault);
    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).shapes)
      .toEqual([expect.objectContaining({ type: "arrow", stroke: "#37b24d" })]);
  });

  test("노트 안에서 복사해 둘이 된 이미지를 편집하면 그 블록만 사본으로 떨어져 나간다", async ({ page, vault }) => {
    await pastedNote(page, "복사");
    const original = await editorBody(page).locator("figure").first().getAttribute("data-img");
    await editorBody(page).locator("figure img").click();
    await page.keyboard.press("Control+c");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Control+v");
    await expect(editorBody(page).locator("figure")).toHaveCount(2);

    await openImageEditor(page, 1);
    await dragOnCanvas(page, [0.2, 0.2], [0.5, 0.5]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const ids = await editorBody(page).locator("figure").evaluateAll((figures) => figures.map((figure) => figure.getAttribute("data-img")));
    expect(ids[0]).toBe(original);
    expect(ids[1]).not.toBe(original);
    expect(await imageFolders(vault)).toHaveLength(2);
    const untouched = JSON.parse(await readFile(join(vault, "assets", original ?? "", "scene.json"), "utf8"));
    expect(untouched.shapes).toEqual([]);
    await expect.poll(() => readText(noteFile(vault, "복사.html")), { timeout: 6000 }).toContain(`data-img="${ids[1]}"`);
  });

  test("텍스트: 눌러서 쓰고 Enter 로 확정, 다시 눌러 고치고, 비우면 지워진다", async ({ page, vault }) => {
    await pastedNote(page, "글자");
    await openImageEditor(page);
    await page.keyboard.press("t");
    const box = await page.locator(".image-overlay").boundingBox();
    if (box === null) throw new Error("캔버스가 없다");
    await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.3);
    const input = page.getByRole("textbox", { name: "글자" });
    await expect(input).toBeFocused();
    await page.keyboard.insertText("여기를 체크");
    await page.keyboard.press("Enter");
    await expect(input).toHaveCount(0);

    // 같은 글자를 다시 눌러 고친다
    await page.mouse.click(box.x + box.width * 0.22, box.y + box.height * 0.32);
    await expect(input).toHaveValue("여기를 체크");
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText("두 번째");
    await page.keyboard.press("Enter");

    // 다른 곳에 하나 더 쓰고 비워서 지운다
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.7);
    await page.keyboard.insertText("지울 글자");
    await page.keyboard.press("Enter");
    await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.72);
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Enter");

    await page.keyboard.press("Escape");
    const [folder = ""] = await imageFolders(vault);
    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).shapes)
      .toEqual([expect.objectContaining({ type: "text", text: "두 번째", color: "#1c7ed6", background: null })]);
  });

  test("번호: 누를 때마다 1, 2, 3 이 차례로 찍힌다", async ({ page, vault }) => {
    await pastedNote(page, "번호");
    await openImageEditor(page);
    await page.keyboard.press("n");
    const box = await page.locator(".image-overlay").boundingBox();
    if (box === null) throw new Error("캔버스가 없다");
    for (const x of [0.2, 0.5, 0.8]) await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.5);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const [folder = ""] = await imageFolders(vault);
    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).shapes.map((shape: { value: number }) => shape.value))
      .toEqual([1, 2, 3]);
  });

  test("자르기: 범위를 줄이면 합성 결과가 잘리고, 다시 넓히면 숨었던 표시가 그대로 돌아온다", async ({ page, vault }) => {
    await pastedNote(page, "자르기");
    await openImageEditor(page);
    await dragOnCanvas(page, [0.8, 0.2], [0.95, 0.5]); // 오른쪽 끝의 사각형
    await page.keyboard.press("Escape");

    await page.keyboard.press("c");
    const east = page.locator('.image-crop-handle[data-edge="e"]');
    const handle = await east.boundingBox();
    const frame = await page.locator(".image-overlay").boundingBox();
    if (handle === null || frame === null) throw new Error("손잡이가 없다");
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(frame.x + frame.width * 0.5, handle.y + handle.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "이미지 편집" })).toHaveCount(0);

    const [folder = ""] = await imageFolders(vault);
    const sceneOf = async () => JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8"));
    await expect.poll(async () => (await sceneOf()).crop?.w).toBeLessThan(260);
    const pngWidth = async () => (await readFile(join(vault, "assets", folder, "composite.png"))).readUInt32BE(16);
    await expect.poll(pngWidth).toBe((await sceneOf()).crop.w);
    // 원본은 그대로다
    expect((await readFile(join(vault, "assets", folder, "original.png"))).readUInt32BE(16)).toBe(400);

    // 다시 열어 원래 크기로 넓힌다
    await openImageEditor(page);
    await page.keyboard.press("c");
    await page.getByRole("button", { name: "원래 크기로" }).click();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await sceneOf()).crop).toBeNull();
    expect((await sceneOf()).shapes).toHaveLength(1);
    await expect.poll(pngWidth).toBe(400);
  });

  test("composite.png 를 지우면 원본과 scene.json 으로 다시 만들어진다", async ({ page, vault }) => {
    await pastedNote(page, "되살리기");
    await openImageEditor(page);
    await dragOnCanvas(page, [0.2, 0.2], [0.6, 0.7]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const [folder = ""] = await imageFolders(vault);
    const composite = join(vault, "assets", folder, "composite.png");
    await expect.poll(async () => (await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).includes("rect")).toBe(true);
    const edited = await readFile(composite);

    // 노트 파일에 이미지가 저장된 뒤에 다시 연다
    await expect.poll(() => readText(noteFile(vault, "되살리기.html")), { timeout: 6000 }).toContain(`data-img="${folder}"`);
    await rm(composite);
    await page.evaluate("location.reload()");
    await openNote(page, "되살리기");
    await expect.poll(() => editorBody(page).locator("figure img").evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(400);
    expect((await readFile(composite)).equals(edited)).toBe(true);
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
    await page.keyboard.press("m");
    await dragOnCanvas(page, [0, 0], [1, 1]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const [folder = ""] = await imageFolders(vault);
    await expect.poll(async () => (await readFile(join(vault, "assets", folder, "scene.json"), "utf8")).includes("mosaic")).toBe(true);

    // scene.json 다음에 composite.png 를 쓴다. 다 쓸 때까지 기다린다
    const distinctInFirstBlock = () => page.evaluate(async (imageId) => {
      const blob = await (await fetch(`devnote-asset://${imageId}/composite.png?check=${Date.now()}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, 6, 6).data; // 첫 블록 안
      return new Set(Array.from({ length: 36 }, (_, index) => pixels[index * 4])).size;
    }, folder);
    await expect.poll(distinctInFirstBlock).toBe(1);
  });

  test("이미지에 마우스를 올려 편집 버튼으로도 연다", async ({ page }) => {
    await pastedNote(page, "버튼");
    await editorBody(page).locator("figure img").hover();
    await page.getByRole("button", { name: "편집" }).click();
    await expect(page.getByRole("dialog", { name: "이미지 편집" })).toBeVisible();
  });
});
