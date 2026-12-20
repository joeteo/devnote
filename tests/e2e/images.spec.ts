import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clipboardImage, editorBody, expect, noteFile, openNote, pasteImage, readText, seed, statusBar, test, typeAtEnd } from "./app.js";

const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const assetFolders = async (vault: string): Promise<string[]> => (await readdir(join(vault, "assets"))).filter((name) => name.startsWith("img_"));

test.describe("이미지", () => {
  test("고른 이미지의 모서리를 끌면 비율을 지킨 채 폭이 바뀌고(본문 대비 %), 더블클릭하면 원래 크기로 돌아간다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '크기');");
    await openNote(page, "크기");
    await editorBody(page).click();
    await pasteImage(page, 1600, 800);
    const figure = editorBody(page).locator("figure[data-img]");
    const image = figure.locator("img");
    await image.click();
    const handle = figure.locator(".figure-resize-handle.bottom-right");
    await expect(handle).toBeVisible();

    const before = await image.boundingBox();
    const area = await figure.boundingBox();
    const grip = await handle.boundingBox();
    if (before === null || area === null || grip === null) throw new Error("이미지 위치를 읽지 못했다");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    // 가운데 정렬이라 양쪽이 함께 줄어든다: 잡은 자리에서 본문 폭의 1/4 만큼 끌면 절반
    await page.mouse.move(grip.x + grip.width / 2 - area.width / 4, grip.y + grip.height / 2, { steps: 6 });
    await expect(figure.locator(".figure-size-badge")).toHaveText(/^(49|50|51)%$/);
    await page.mouse.up();

    const width = Number(await figure.getAttribute("data-width"));
    expect(width).toBeGreaterThanOrEqual(49);
    expect(width).toBeLessThanOrEqual(51);
    const after = await image.boundingBox();
    expect(Math.abs((after?.width ?? 0) - (area.width * width) / 100)).toBeLessThan(2);
    expect(Math.abs((after?.height ?? 0) - (after?.width ?? 0) / 2)).toBeLessThan(2);
    await expect.poll(() => readText(noteFile(vault, "크기.html")), { timeout: 6000 }).toMatch(new RegExp(`<figure data-img="img_[0-9a-f]{12}" data-width="${width}">`));

    await page.evaluate("location.reload()");
    await openNote(page, "크기");
    await expect(figure).toHaveAttribute("data-width", String(width));
    await image.click();
    await handle.dblclick();
    await expect(figure).not.toHaveAttribute("data-width", /.*/);
    await expect.poll(() => readText(noteFile(vault, "크기.html")), { timeout: 6000 }).toMatch(/<figure data-img="img_[0-9a-f]{12}">/);
  });

  test("원래 크기가 본문보다 작은 이미지도 모서리를 끌어 본문 폭까지 키운다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '키우기');");
    await openNote(page, "키우기");
    await editorBody(page).click();
    await pasteImage(page, 300, 150);
    const figure = editorBody(page).locator("figure[data-img]");
    const image = figure.locator("img");
    await image.click();
    const handle = figure.locator(".figure-resize-handle.bottom-right");
    const area = await figure.boundingBox();
    const grip = await handle.boundingBox();
    if (area === null || grip === null) throw new Error("이미지 위치를 읽지 못했다");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width + 200, grip.y, { steps: 8 });
    await expect(figure.locator(".figure-size-badge")).toHaveText("100%");
    await page.mouse.up();

    await expect(figure).toHaveAttribute("data-width", "100");
    const after = await image.boundingBox();
    expect(Math.abs((after?.width ?? 0) - area.width)).toBeLessThan(2);
    await expect.poll(() => readText(noteFile(vault, "키우기.html")), { timeout: 6000 }).toMatch(/<figure data-img="img_[0-9a-f]{12}" data-width="100">/);
  });

  test("캡처를 붙여넣으면 이미지 블록이 되고, 원본은 assets 에, 노트에는 상대 경로로 저장된다", async ({ page, vault }) => {
    await seed(page, "const c = (await v.createCategory('', '보드')).path; await v.createNote(c, '캡처');");
    await page.locator(".tree-row").first().click();
    await openNote(page, "캡처");
    await typeAtEnd(page, "아래는 화면입니다");
    await pasteImage(page, 320, 180);

    const image = editorBody(page).locator("figure[data-img] img");
    await expect(image).toHaveCount(1);
    // devnote-asset 주소로 실제 파일을 읽어 그렸다
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(320);

    const [folder] = await assetFolders(vault);
    expect(folder).toMatch(/^img_[0-9a-f]{12}$/);
    const scene = JSON.parse(await readFile(join(vault, "assets", folder ?? "", "scene.json"), "utf8"));
    expect(scene.base).toEqual({ w: 320, h: 180 });
    await expect.poll(() => readText(noteFile(vault, "보드", "캡처.html")), { timeout: 6000 }).toContain(
      `<img src="../../assets/${folder}/composite.png" width="320" height="180">`,
    );
  });

  test("캡션을 달면 figcaption 으로 저장되고, 다시 열어도 이미지와 캡션이 그대로다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '캡션');");
    await openNote(page, "캡션");
    await editorBody(page).click();
    await pasteImage(page, 200, 100);
    const figure = editorBody(page).locator("figure[data-img]");
    await figure.locator("img").click();
    await expect(figure).toHaveClass(/ProseMirror-selectednode/);
    await expect(figure.locator("figcaption")).toBeVisible();

    await page.keyboard.press("Enter");
    await page.keyboard.insertText("기능 체크 화면");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("이미지 아래 문단");
    await expect.poll(() => readText(noteFile(vault, "캡션.html")), { timeout: 6000 }).toMatch(
      /<figcaption>기능 체크 화면<\/figcaption>\s*<\/figure>\s*<p>이미지 아래 문단<\/p>/,
    );

    await page.evaluate("location.reload()");
    await openNote(page, "캡션");
    await expect(figure.locator("figcaption")).toHaveText("기능 체크 화면");
    await expect.poll(() => figure.locator("img").evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(200);
  });

  test("캡션 글자를 마우스로 끌면 이미지가 아니라 글자가 골라지고, 친 글자로 바뀐다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '캡션고르기');");
    await openNote(page, "캡션고르기");
    await editorBody(page).click();
    await pasteImage(page, 400, 200);
    const figure = editorBody(page).locator("figure[data-img]");
    await figure.locator("img").click();
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("기능 체크 화면");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("아래 문단");

    // 캡션 글자 처음부터 끝까지 끈다(사람처럼 여러 걸음으로)
    const caption = figure.locator("figcaption");
    const box = await caption.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, right: rect.right, y: rect.top + rect.height / 2 };
    });
    await page.mouse.move(box.left + 1, box.y);
    await page.mouse.down();
    await page.mouse.move(box.right - 1, box.y, { steps: 12 });
    await page.mouse.up();
    await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("기능 체크 화면");

    await page.keyboard.insertText("새 캡션");
    await expect(caption).toHaveText("새 캡션");
    await expect(figure.locator("img")).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "캡션고르기.html")), { timeout: 6000 }).toContain("<figcaption>새 캡션</figcaption>");
  });

  test("캡션 글 옆 빈 곳에서 끌어도 글자가 골라지고, 복사해 빈 줄에 붙이면 캡션 글만 들어간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '캡션복사');");
    await openNote(page, "캡션복사");
    await editorBody(page).click();
    await pasteImage(page, 400, 200);
    const figure = editorBody(page).locator("figure[data-img]");
    await figure.locator("img").click();
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("기능 체크 화면");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("아래 문단");

    // 캡션 글 오른쪽 빈 곳(그림 폭 안)에서 글 처음까지 끈다
    const caption = figure.locator("figcaption");
    const area = await figure.boundingBox();
    const text = await caption.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, y: rect.top + rect.height / 2 };
    });
    if (area === null) throw new Error("그림 위치를 읽지 못했다");
    await page.mouse.move(area.x + area.width - 10, text.y);
    await page.mouse.down();
    await page.mouse.move(text.left + 1, text.y, { steps: 12 });
    await page.mouse.up();
    await expect(figure).not.toHaveClass(/ProseMirror-selectednode/);
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("기능 체크 화면");

    await page.keyboard.press("ControlOrMeta+c");
    await editorBody(page).locator("p", { hasText: "아래 문단" }).click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(editorBody(page).locator(":scope > p").filter({ hasText: /^기능 체크 화면$/ })).toHaveCount(1);
    await expect(editorBody(page).locator("figure[data-img]")).toHaveCount(1);
  });

  test("캡션이 빈 이미지는 고르지 않으면 캡션 자리를 비워 둔다", async ({ page }) => {
    await seed(page, "await v.createNote('', '빈 캡션');");
    await openNote(page, "빈 캡션");
    await typeAtEnd(page, "위");
    await pasteImage(page, 120, 60);
    await typeAtEnd(page, "아래");
    await expect(editorBody(page).locator("figure figcaption")).toBeHidden();
  });

  test("같은 캡처를 두 번 붙여도 이미지마다 폴더가 따로다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '두 장');");
    await openNote(page, "두 장");
    await editorBody(page).click();
    await pasteImage(page, 64, 64);
    await expect(editorBody(page).locator("figure[data-img]")).toHaveCount(1);
    await pasteImage(page, 64, 64);
    await expect(editorBody(page).locator("figure[data-img]")).toHaveCount(2);
    const ids = await editorBody(page).locator("figure[data-img]").evaluateAll((figures) => figures.map((figure) => figure.getAttribute("data-img")));
    expect(new Set(ids).size).toBe(2);
    expect(await assetFolders(vault)).toHaveLength(2);
  });

  test("캡션을 쓰다가 붙여넣으면 그 이미지 아래에 들어가고 이어 쓰는 글은 문단이 된다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '이어 붙이기');");
    await openNote(page, "이어 붙이기");
    await editorBody(page).click();
    await pasteImage(page, 80, 40);
    // 작은 이미지는 위쪽을 마우스를 올리면 뜨는 버튼이 덮는다. 버튼이 없는 왼쪽 아래를 눌러 고른다
    await editorBody(page).locator("figure img").click({ position: { x: 8, y: 32 } });
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("첫 캡션");
    await pasteImage(page, 80, 40);
    await expect(editorBody(page).locator("figure[data-img]")).toHaveCount(2);
    await page.keyboard.insertText("뒤 문단");
    await expect.poll(() => readText(noteFile(vault, "이어-붙이기.html")), { timeout: 6000 }).toMatch(
      /<figcaption>첫 캡션<\/figcaption>\s*<\/figure>\s*<figure[^>]*>\s*<img[^>]*>\s*<\/figure>\s*<p>뒤 문단<\/p>/,
    );
  });

  test("이미지에 마우스를 올려 크게 보기를 누르면 확대 뷰가 열리고 Esc 로 닫힌다", async ({ page }) => {
    await seed(page, "await v.createNote('', '확대');");
    await openNote(page, "확대");
    await editorBody(page).click();
    await pasteImage(page, 3000, 1600);
    const figure = editorBody(page).locator("figure[data-img]");
    await figure.locator("img").click();
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("큰 캡처");

    await figure.locator("img").hover();
    await page.getByRole("button", { name: "크게 보기" }).click();
    const viewer = page.getByRole("dialog", { name: "크게 보기" });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByText("큰 캡처")).toBeVisible();
    const image = viewer.locator("img");
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(3000);

    // 창보다 크면 눌러서 원본 크기로 본다
    expect(await image.evaluate((element) => element.clientWidth)).toBeLessThan(3000);
    await image.click();
    await expect.poll(() => image.evaluate((element) => element.clientWidth)).toBe(3000);

    // 보는 동안 친 키는 본문에 들어가지 않는다
    await page.keyboard.type("x");
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(editorBody(page)).not.toContainText("x");
  });

  test("확대 뷰: 휠로 포인터 자리를 중심으로 키우고(800% 까지), 끌어서 옮기며, 배율 막대와 Ctrl+0 으로 맞춤에 돌아간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '확대 이동');");
    await openNote(page, "확대 이동");
    await editorBody(page).click();
    await pasteImage(page, 400, 200);
    const figure = editorBody(page).locator("figure[data-img]");
    await figure.locator("img").hover();
    await page.getByRole("button", { name: "크게 보기" }).click();
    const viewer = page.getByRole("dialog", { name: "크게 보기" });
    const image = viewer.locator("img");
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(400);
    const rect = async () => image.evaluate((element) => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    // 창보다 작은 그림은 원래 크기로 열린다
    expect((await rect()).width).toBe(400);
    const zoomBar = viewer.getByRole("group", { name: "배율" });
    await expect(zoomBar).toContainText("100%");

    // 그림의 오른쪽 1/4 자리에서 키우면 그 자리가 포인터 아래에 남는다
    const start = await rect();
    const point = { x: start.x + start.width * 0.75, y: start.y + start.height * 0.5 };
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel(0, -100);
    await page.mouse.wheel(0, -100);
    await expect.poll(async () => (await rect()).width).toBeGreaterThan(500);
    await expect(zoomBar).toContainText(`${Math.round(((await rect()).width / 400) * 100)}%`);
    const zoomed = await rect();
    expect(Math.abs((point.x - zoomed.x) / zoomed.width - 0.75)).toBeLessThan(0.01);
    expect(Math.abs((point.y - zoomed.y) / zoomed.height - 0.5)).toBeLessThan(0.01);

    // 끌면 옮겨지고, 그림 밖에서 떼도 확대 뷰는 닫히지 않는다
    await page.mouse.down();
    await page.mouse.move(point.x - 120, point.y + 300, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await rect()).x - zoomed.x)).toBe(-120);
    await expect(viewer).toBeVisible();

    // 아무리 키워도 원본의 8배까지다
    for (let tick = 0; tick < 30; tick += 1) await page.mouse.wheel(0, -100);
    await expect.poll(async () => Math.round((await rect()).width)).toBe(3200);
    await expect(zoomBar).toContainText("800%");

    // 배율 막대의 축소·맞춤, Ctrl+0
    await zoomBar.getByRole("button", { name: "축소" }).click();
    await expect.poll(async () => Math.round((await rect()).width)).toBe(2560);
    await zoomBar.getByRole("button", { name: "화면에 맞춤" }).click();
    await expect.poll(async () => (await rect()).width).toBe(400);
    await zoomBar.getByRole("button", { name: "확대" }).click();
    await expect.poll(async () => Math.round((await rect()).width)).toBe(500);
    await expect(viewer).toBeVisible();
    await page.keyboard.press("ControlOrMeta+0");
    await expect.poll(async () => (await rect()).width).toBe(400);
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
  });

  test("이미지를 우클릭해 이미지 복사를 고르면 원래 크기 그림이 클립보드에 들어간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '복사할 그림');");
    await openNote(page, "복사할 그림");
    await editorBody(page).click();
    await pasteImage(page, 1600, 900);
    await editorBody(page).locator("figure img").click({ button: "right" });
    // 묶음: 이미지 복사 | ID 복사
    await expect(page.getByRole("menuitem")).toHaveText(["이미지 복사", "ID 복사"]);
    await expect(page.locator(".context-menu-separator")).toHaveCount(1);
    await page.getByRole("menuitem", { name: "이미지 복사" }).click();
    await expect(statusBar(page)).toContainText("이미지를 복사했습니다.");
    // 붙여 넣은 그림은 본문 폭으로 줄여 보이지만 복사는 원래 크기다
    expect(await clipboardImage(page)).toMatchObject({ width: 1600, height: 900, corner: "#1c7ed6" });
  });

  test("편집한 이미지는 우클릭에 원본 이미지 복사가 더 있고, 자르기 전 원래 그림을 넣는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '자른 그림');");
    await openNote(page, "자른 그림");
    await editorBody(page).click();
    await pasteImage(page, 1600, 900);
    await expect.poll(() => readText(noteFile(vault, "자른-그림.html"))).toContain("data-img=");
    // 이미지 편집기에서 자른 것과 같은 장면을 둔다(왼쪽 위 절반)
    const [folder] = (await readdir(join(vault, "assets"))).filter((name) => name.startsWith("img_"));
    const scene = join(vault, "assets", folder!, "scene.json");
    await writeFile(scene, JSON.stringify({ ...JSON.parse(await readFile(scene, "utf8")), crop: { x: 0, y: 0, w: 800, h: 450 } }));
    await editorBody(page).locator("figure img").click({ button: "right" });
    await expect(page.getByRole("menuitem")).toHaveText(["이미지 복사", "원본 이미지 복사", "ID 복사"]);
    await page.getByRole("menuitem", { name: "원본 이미지 복사" }).click();
    await expect(statusBar(page)).toContainText("이미지를 복사했습니다.");
    expect(await clipboardImage(page)).toMatchObject({ width: 1600, height: 900 });
  });

  test("/ 메뉴의 이미지로 파일을 고르면 그 자리에 들어간다", async ({ page }) => {
    await seed(page, "await v.createNote('', '파일');");
    await openNote(page, "파일");
    // 진짜 파일 창을 열지 않고 고른 파일을 바로 넘긴다. Playwright 의 filechooser 가로채기는 가끔 늦어
    // 실제 Windows 파일 창이 화면에 떴다(12번에 3번)
    await page.evaluate((bytes) => {
      HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
        if (this.type !== "file") return;
        const transfer = new DataTransfer();
        transfer.items.add(new File([new Uint8Array(bytes)], "dot.png", { type: "image/png" }));
        this.files = transfer.files;
        this.dispatchEvent(new Event("change"));
      };
    }, [...PIXEL_PNG]);
    await editorBody(page).click();
    await page.keyboard.type("/이미지");
    await page.keyboard.press("Enter");
    await expect(editorBody(page).locator("figure[data-img] img")).toHaveAttribute("width", "1");
  });
});
