import { stat } from "node:fs/promises";
import { join } from "node:path";
import { expect, exportFolder, seed, statusBar, test, treeRow } from "./app.js";
import { referenceNoteHtml } from "../fixtures/reference-note.js";

// 완료 기준(제작 계획 M5): 캡처 20장 분량 노트의 단일 HTML 이 리샘플링 기본값에서 5MB 이하
test("캡처 20장 노트의 HTML 은 5MB 이하다", async ({ page, vault }) => {
  test.setTimeout(90_000);
  await seed(page, "await v.createNote('', '글 많은 노트');");
  // 실제 캡처처럼 글자·코드가 가득한 앱 화면을 찍어 쓴다(창 1.5배 배율이면 2160px 폭)
  await page.evaluate(async (body) => {
    const created = await window.devnote.vault.createNote("", "캡처 화면");
    if (!created.result.ok) throw new Error("create");
    const note = created.result.note;
    await window.devnote.vault.saveNote(note.categoryPath, note.fileName, body.replace(/data-id="[^"]+"/, `data-id="${note.id}"`));
  }, referenceNoteHtml("img_000000000000").replace(/<figure[\s\S]*?<\/figure>|<div data-figgroup[\s\S]*?<\/div>/g, ""));
  await page.evaluate("location.reload()");
  await page.locator(".tree-panel").waitFor();
  await treeRow(page, "내보내기 기준 노트").click();
  await page.locator(".note-body .ProseMirror").waitFor();
  await page.waitForTimeout(800);

  const captures: string[] = [];
  const scroll = page.locator(".editor-scroll");
  for (let index = 0; index < 20; index += 1) {
    await scroll.evaluate((element, y) => element.scrollTo(0, y), (index % 5) * 300);
    const png = await page.screenshot();
    captures.push(png.toString("base64"));
  }
  const imageIds = await page.evaluate(async (pngs) => {
    const ids: string[] = [];
    for (const base64 of pngs) {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      ids.push((await window.devnote.vault.importImage(bytes)).imageId);
    }
    return ids;
  }, captures);
  await page.evaluate(async (ids) => {
    const tree = await window.devnote.vault.tree();
    const note = tree.children.find((child) => child.kind === "note" && child.title === "글 많은 노트");
    if (note === undefined || note.kind !== "note") throw new Error("note");
    const figures = ids.map((id, index) => `<figure data-img="${id}"><img src="x" width="2160" height="1353"><figcaption>캡처 ${index + 1}</figcaption></figure>`).join("\n");
    const html = `<!-- devnote v1 -->\n<article data-id="${note.id}">\n<h1>글 많은 노트</h1>\n<p>캡처 스무 장</p>\n${figures}\n</article>\n`;
    const saved = await window.devnote.vault.saveNote(note.categoryPath, note.fileName, html);
    if (!saved.ok) throw new Error(JSON.stringify(saved.violations));
  }, imageIds);
  await page.evaluate("location.reload()");
  await page.locator(".tree-panel").waitFor();

  await treeRow(page, "글 많은 노트").click({ button: "right" });
  await page.getByRole("menuitem", { name: "내보내기…" }).click();
  const dialog = page.getByRole("dialog", { name: "내보내기" });
  await dialog.getByRole("radio", { name: /HTML/ }).check();
  await dialog.getByRole("button", { name: "내보내기…" }).click();
  await expect(statusBar(page)).toContainText("글 많은 노트.html 파일로 내보냈습니다.", { timeout: 60_000 });
  const size = (await stat(join(exportFolder(vault), "글 많은 노트.html"))).size;
  console.log(`캡처 20장 HTML: ${(size / 1024 / 1024).toFixed(2)}MB`);
  expect(size).toBeLessThan(5 * 1024 * 1024);
});
