import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { joinNote, splitNote } from "../../src/mcp/note-parts.js";
import { editorBody, expect, openNote, test as appTest } from "../../tests/e2e/app.js";
import { chooseTool, click, clickTool, drag, imageBox, leave, openImageEditor, type Box } from "../../tests/e2e/image-editor-kit.js";
import { LOCALES } from "../../src/shared/i18n/index.js";
import { McpDriver } from "../capture/mcp-driver.js";
import { SAMPLE_CONTENT, linkedBody, mainBody } from "./content/index.js";

/** 새 Vault 를 만들 때 복사하는 샘플(main/sample-vault.ts). 언어마다 한 벌(<언어>/), 이 스크립트가 통째로 다시 만든다 */
const OUTPUT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../resources/sample-vault");

/** 캡처의 상단 바에 보이는 Vault 이름이 사용자의 기본 Vault 와 같게, 이름이 DevNote 인 폴더에서 만든다 */
const test = appTest.extend<{ vault: string }>({
  vault: async ({}, use) => {
    const parent = await mkdtemp(join(tmpdir(), "devnote-sample-"));
    await use(join(parent, "DevNote"));
    await rm(parent, { recursive: true, force: true });
  },
});

/** 화면 요소의 자리를 캡처 위 비율(0~1)로 */
async function fractionOf(page: import("@playwright/test").Page, selector: string, size: { width: number; height: number }): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`화면에 없다: ${selector}`);
  return { x: box.x / size.width, y: box.y / size.height, width: box.width / size.width, height: box.height / size.height };
}

/**
 * 샘플 노트를 실제 앱으로 만든다: 노트 둘을 만들고, 앱 화면을 캡처해 넣고, 이미지 편집기로 상자와 번호를 그린다.
 * 저장은 앱의 형식 검사·정규화를 거치므로 결과는 앱이 쓴 노트 그대로다. npm run sample-vault
 */
for (const language of LOCALES) {
  test.describe(language, () => {
    test.use({ language });

    test("샘플 노트", async ({ page, vault }) => {
      test.setTimeout(120_000);
      const content = SAMPLE_CONTENT[language];
      const OUTPUT = join(OUTPUT_ROOT, language);
      const made = await page.evaluate(
        async ({ folder, main, linked }) => {
          const v = window.devnote.vault;
          const { path } = await v.createCategory("", folder);
          const first = await v.createNote(path, main);
          const second = await v.createNote(path, linked);
          if (!first.result.ok || !second.result.ok) throw new Error("노트를 만들지 못했다");
          await v.setChildOrder(path, [first.result.note.fileName, second.result.note.fileName]);
          return { path, main: first.result.note, linked: second.result.note };
        },
        { folder: content.folder, main: content.mainTitle, linked: content.linkedTitle },
      );
      /** 노트 파일의 본문만 바꿔 앱으로 저장한다 */
      const save = async (fileName: string, body: string): Promise<void> => {
        const current = await page.evaluate(({ path, name }) => window.devnote.vault.readNote(path, name), { path: made.path, name: fileName });
        const html = joinNote(splitNote(current), body);
        const reply = await page.evaluate(({ path, name, next }) => window.devnote.vault.saveNote(path, name, next), { path: made.path, name: fileName, next: html });
        if (!reply.ok) throw new Error(`저장 형식에 맞지 않는다: ${JSON.stringify(reply.violations)}`);
      };
      await save(made.linked.fileName, linkedBody(content, made.main.id));

      // 링크한 노트를 연 앱 화면을 캡처한다
      await page.evaluate("location.reload()");
      await page.locator(".tree-panel").waitFor();
      await page.locator(".tree-row").filter({ hasText: content.folder }).first().click();
      await openNote(page, content.linkedTitle);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
      const png = await page.screenshot({ type: "png" });
      const size = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
      const marks = {
        tree: await fractionOf(page, ".tree-panel", size),
        toolbar: await fractionOf(page, ".editor-toolbar", size),
        body: await fractionOf(page, ".note-body", size),
      };
      const image = await page.evaluate((bytes) => window.devnote.vault.importImage(new Uint8Array(bytes)), [...png]);
      const figure = `<figure data-img="${image.imageId}"><img src="" width="${image.width}" height="${image.height}"><figcaption>${content.figureCaption}</figcaption></figure>`;
      await save(made.main.fileName, mainBody(content, figure, made.linked.id));

      // 둘러보기 노트의 그림에 상자와 번호를 그린다
      await page.evaluate("location.reload()");
      await page.locator(".tree-panel").waitFor();
      await openNote(page, content.mainTitle);
      await editorBody(page).locator("figure img").first().scrollIntoViewIfNeeded();
      await openImageEditor(page);
      const box = await imageBox(page, [image.width, image.height]);
      const inset = 0.006;
      await chooseTool(page, "r");
      await drag(page, box, [marks.tree.x + inset, marks.tree.y + inset], [marks.tree.x + marks.tree.width - inset, marks.tree.y + marks.tree.height - inset]);
      await clickTool(page, "n");
      // 번호는 글자를 가리지 않게 각 영역의 빈 자리에 둔다
      await click(page, box, [marks.tree.x + marks.tree.width * 0.85, marks.tree.y + marks.tree.height * 0.5]);
      await click(page, box, [marks.toolbar.x + marks.toolbar.width * 0.92, marks.toolbar.y + marks.toolbar.height * 0.72]);
      await click(page, box, [marks.body.x + marks.body.width * 0.85, marks.body.y + marks.body.height * 0.75]);
      await leave(page);
      const scene = join(vault, "assets", image.imageId, "scene.json");
      await expect.poll(async () => (JSON.parse(await readFile(scene, "utf8")) as { elements: unknown[] }).elements.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(4);
      await expect(editorBody(page).locator("figure img").first()).toHaveAttribute("src", /\?v=1$/);

      // 캔버스는 AI 와 같은 형식(data-canvas·data-marks)으로 MCP 서버가 그려 넣는다
      const trash = await mkdtemp(join(tmpdir(), "devnote-sample-trash-"));
      const mcp = await McpDriver.start(vault, trash);
      let canvasId: string;
      try {
        const placed = await mcp.tool("edit_note", { id: made.main.id, edits: [{ old_text: "<p>__CANVAS__</p>", new_text: content.canvas }] });
        canvasId = /(img_[0-9a-f]{12})/.exec(placed)?.[1] ?? "";
        if (canvasId === "") throw new Error(`캔버스를 넣지 못했다: ${placed}`);
      } finally {
        await mcp.close();
        await rm(trash, { recursive: true, force: true });
      }

      // 앱이 쓴 노트·그림만 담는다(설정·버전·색인은 새 Vault 가 스스로 만든다)
      await rm(OUTPUT, { recursive: true, force: true });
      await mkdir(join(OUTPUT, "assets"), { recursive: true });
      await cp(join(vault, "notes"), join(OUTPUT, "notes"), { recursive: true });
      for (const id of [image.imageId, canvasId]) await cp(join(vault, "assets", id), join(OUTPUT, "assets", id), { recursive: true });
    });
  });
}
