import type { Locator, Page } from "@playwright/test";
import { editorBody, expect, noteFile, openNote, pasteImage, readText, seed, test } from "./app.js";

/**
 * 이미지 끌어 놓기. Electron 의 OS 끌기 루프는 Playwright 가 몰 수 없어 DragEvent 를 직접 보낸다.
 * xRatio 는 놓을 이미지 폭에서의 위치(0 왼쪽 끝 ~ 1 오른쪽 끝).
 */
async function dragImage(page: Page, from: number, to: number, xRatio: number): Promise<void> {
  await editorBody(page).evaluate(
    (root, args) => {
      const images = Array.from(root.querySelectorAll<HTMLImageElement>("figure[data-img] img"));
      const source = images[args.from];
      const target = images[args.to];
      if (source === undefined || target === undefined) throw new Error("이미지가 없다");
      const data = new DataTransfer();
      const at = (element: Element, x: number) => {
        const rect = element.getBoundingClientRect();
        return { clientX: rect.left + rect.width * x, clientY: rect.top + rect.height / 2 };
      };
      source.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: data, ...at(source, 0.5) }));
      target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data, ...at(target, args.xRatio) }));
      target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data, ...at(target, args.xRatio) }));
      source.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: data }));
    },
    { from, to, xRatio },
  );
}

async function threeImages(page: Page, title: string): Promise<void> {
  await seed(page, `await v.createNote('', '${title}');`);
  await openNote(page, title);
  await editorBody(page).click();
  for (const count of [1, 2, 3]) {
    await pasteImage(page, 300 + count * 40, 160);
    await expect(editorBody(page).locator("figure[data-img]")).toHaveCount(count);
  }
}

/** 묶음 안 그림을 고른다. 좁은 그림은 마우스를 올리면 뜨는 단추(크게 보기)가 가운데를 덮으므로 단추가 없는 왼쪽 아래를 누른다 */
async function pickImage(image: Locator): Promise<void> {
  const size = await image.boundingBox();
  if (size === null) throw new Error("그림이 보이지 않는다");
  await image.click({ position: { x: 8, y: size.height - 8 } });
}

test.describe("이미지 나란히 배치", () => {
  test("다른 이미지의 오른쪽 가장자리에 놓으면 둘이 한 줄로 묶이고, 캡션은 따로다", async ({ page, vault }) => {
    await threeImages(page, "나란히");
    await dragImage(page, 1, 0, 0.9);
    const group = editorBody(page).locator("div[data-figgroup]");
    await expect(group).toHaveCount(1);
    await expect(group.locator("figure")).toHaveCount(2);
    // 높이를 맞추고 폭은 비율대로: 넓은 그림(380×160)이 좁은 그림(340×160)보다 넓다
    const sizes = await group.locator("figure img").evaluateAll((images) => images.map((image) => image.getBoundingClientRect()).map(({ width, height }) => ({ width, height })));
    const [wide, narrow] = sizes[0] !== undefined && sizes[1] !== undefined && sizes[0].width > sizes[1].width ? [sizes[0], sizes[1]] : [sizes[1], sizes[0]];
    expect(Math.abs((wide?.height ?? 0) - (narrow?.height ?? -9))).toBeLessThanOrEqual(1);
    expect((wide?.width ?? 0) / (narrow?.width ?? 1)).toBeCloseTo(380 / 340, 1);

    await group.locator("figure img").first().click();
    // 고른 이미지의 빈 캡션 안내는 그림 폭에 한 줄로 보인다(글자마다 줄이 바뀌지 않는다)
    const caption = group.locator("figure").first().locator("figcaption");
    expect((await caption.boundingBox())?.height ?? 0).toBeLessThan(30);
    expect(await caption.evaluate((element) => Math.round(element.getBoundingClientRect().width - (element.parentElement?.getBoundingClientRect().width ?? 0)))).toBe(0);
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("수정 전");
    await expect
      .poll(() => readText(noteFile(vault, "나란히.html")), { timeout: 6000 })
      .toMatch(/<div data-figgroup="2">\s*<figure[^>]*>\s*<img[^>]*>\s*<figcaption>수정 전<\/figcaption>\s*<\/figure>\s*<figure[^>]*>\s*<img[^>]*>\s*<\/figure>\s*<\/div>/);
  });

  test("세 장 묶음에서 그림을 고르고 빈 캡션 안내를 누르면 그 캡션에 커서가 든다", async ({ page }) => {
    await threeImages(page, "빈 캡션");
    await dragImage(page, 1, 0, 0.9);
    await dragImage(page, 2, 1, 0.9);
    const figures = editorBody(page).locator("div[data-figgroup] figure");
    await expect(figures).toHaveCount(3);
    for (const index of [0, 1, 2]) {
      await pickImage(figures.nth(index).locator("img"));
      const caption = await figures.nth(index).locator("figcaption").boundingBox();
      if (caption === null) throw new Error("캡션 안내가 보이지 않는다");
      await page.mouse.click(caption.x + caption.width / 2, caption.y + caption.height / 2);
      // 커서가 그 그림의 캡션에 있다
      const caretFigure = await editorBody(page).evaluate((root) => {
        const anchor = window.getSelection()?.anchorNode;
        const element = anchor instanceof Element ? anchor : anchor?.parentElement;
        const figure = element?.closest("figcaption")?.closest("figure");
        return figure === null || figure === undefined ? -1 : Array.from(root.querySelectorAll("div[data-figgroup] figure")).indexOf(figure);
      });
      expect(caretFigure).toBe(index);
      await page.keyboard.type(`캡션${index}`);
    }
    await expect(figures.locator("figcaption")).toHaveText(["캡션0", "캡션1", "캡션2"]);
  });

  test("가운데에 놓으면 묶지 않는다", async ({ page }) => {
    await threeImages(page, "가운데");
    await dragImage(page, 1, 0, 0.5);
    await expect(editorBody(page).locator("div[data-figgroup]")).toHaveCount(0);
  });

  test("세 장까지 묶이고, 묶음 밖으로 끌어내면 한 장 남은 묶음은 풀린다", async ({ page, vault }) => {
    await threeImages(page, "셋");
    await dragImage(page, 1, 0, 0.9);
    await dragImage(page, 2, 1, 0.9);
    await expect(editorBody(page).locator("div[data-figgroup] figure")).toHaveCount(3);
    await expect.poll(() => readText(noteFile(vault, "셋.html")), { timeout: 6000 }).toContain('<div data-figgroup="3">');

    // 묶음 안 두 장을 차례로 끌어내면 묶음이 사라진다
    await pickImage(editorBody(page).locator("div[data-figgroup] figure img").first());
    await page.keyboard.press("ControlOrMeta+x");
    await pickImage(editorBody(page).locator("div[data-figgroup] figure img").first());
    await page.keyboard.press("ControlOrMeta+x");
    await expect(editorBody(page).locator("div[data-figgroup]")).toHaveCount(0);
    await expect(editorBody(page).locator("figure[data-img]")).toHaveCount(1);
  });
});
