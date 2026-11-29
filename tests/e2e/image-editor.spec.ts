import { readdir, readFile } from "node:fs/promises";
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
    await editorBody(page).locator("figure img").dblclick();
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
    await editorBody(page).locator("figure img").dblclick();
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
    await editorBody(page).locator("figure img").dblclick();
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

    await editorBody(page).locator("figure img").nth(1).dblclick();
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

  test("이미지에 마우스를 올려 편집 버튼으로도 연다", async ({ page }) => {
    await pastedNote(page, "버튼");
    await editorBody(page).locator("figure img").hover();
    await page.getByRole("button", { name: "편집" }).click();
    await expect(page.getByRole("dialog", { name: "이미지 편집" })).toBeVisible();
  });
});
