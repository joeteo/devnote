import { existsSync, readdirSync } from "node:fs";
import { mkdir, readdir, readFile, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { editorBody, expect, noteFile, openNote, pasteImage, readText, seed, statusBar, test, treeRow, typeAtEnd } from "./app.js";
import { clickTool, drag, imageBox, leave, openImageEditor } from "./image-editor-kit.js";

const shotDir = process.env["DEVNOTE_SHOT_DIR"];

test.describe("휴지통", () => {
  test("노트를 지우면 묻지 않고, 알림의 되돌리기와 트리 Ctrl+Z 로 원래 자리에 돌아온다", async ({ page }) => {
    await seed(page, "const f = (await v.createCategory('', '폴더')).path; for (const t of ['가', '나', '다']) await v.createNote(f, t);");
    await treeRow(page, "폴더").click();
    await treeRow(page, "나").click();
    await page.keyboard.press("Delete");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(treeRow(page, "나")).toHaveCount(0);
    await statusBar(page).getByRole("button", { name: "되돌리기" }).click();
    await expect(treeRow(page, "나")).toBeVisible();
    const order = page.locator(".tree-row .tree-label");
    await expect(order).toContainText(["폴더", "가", "나", "다"]);

    await treeRow(page, "다").click();
    await page.keyboard.press("Delete");
    await expect(treeRow(page, "다")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(treeRow(page, "다")).toBeVisible();
  });

  test("노트가 든 폴더는 늘 묻고, 노트 하나는 설정을 켰을 때만 묻는다", async ({ page }) => {
    await seed(page, "const a = (await v.createCategory('', '큰 폴더')).path; await v.createNote(a, '안'); await v.createNote('', '혼자 노트');");
    await treeRow(page, "큰 폴더").click();
    await page.keyboard.press("Delete");
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("'큰 폴더' 폴더(노트 1개 포함)를 휴지통으로 옮길까요?");
    if (shotDir !== undefined) await page.screenshot({ path: `${shotDir}/h-confirm.png` });
    await confirm.getByRole("button", { name: "취소" }).click();
    await expect(treeRow(page, "큰 폴더")).toBeVisible();

    await page.evaluate("window.devnote.app.updateSettings({ confirmSingleDelete: true })");
    await page.evaluate("location.reload()");
    await page.locator(".tree-panel").waitFor();
    await treeRow(page, "혼자 노트").click();
    await page.keyboard.press("Delete");
    await expect(page.getByRole("alertdialog")).toContainText("'혼자 노트'를 휴지통으로 옮길까요?");
    await page.getByRole("alertdialog").getByRole("button", { name: "휴지통으로 옮기기" }).click();
    await expect(treeRow(page, "혼자 노트")).toHaveCount(0);
  });

  test("휴지통 창에서 복원하고, 완전히 삭제는 확인을 받는다", async ({ page }) => {
    await seed(page, "const f = (await v.createCategory('', '보관')).path; await v.createNote(f, '살릴 노트'); await v.createNote(f, '버릴 노트');");
    await treeRow(page, "보관").click();
    for (const title of ["살릴 노트", "버릴 노트"]) {
      await treeRow(page, title).click();
      await page.keyboard.press("Delete");
      await expect(treeRow(page, title)).toHaveCount(0);
    }
    await page.getByRole("button", { name: "휴지통" }).click();
    const trash = page.getByRole("dialog", { name: "휴지통" });
    await expect(trash.locator(".trash-entry")).toHaveCount(2);
    await expect(trash.locator(".trash-entry").first()).toContainText(/보관 · 오늘 \d\d:\d\d/);
    if (shotDir !== undefined) await page.screenshot({ path: `${shotDir}/h-trash.png` });

    await trash.locator(".trash-entry", { hasText: "살릴 노트" }).getByRole("button", { name: "복원" }).click();
    await expect(treeRow(page, "살릴 노트")).toBeVisible();
    await expect(trash.locator(".trash-entry")).toHaveCount(1);

    await trash.locator(".trash-entry", { hasText: "버릴 노트" }).getByRole("button", { name: "완전히 삭제" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("되살릴 수 없습니다");
    await confirm.getByRole("button", { name: "완전히 삭제" }).click();
    await expect(trash.getByText("휴지통이 비어 있습니다.")).toBeVisible();
    await expect(trash.getByRole("button", { name: "휴지통 비우기" })).toBeDisabled();
  });

  test("휴지통 비우기는 확인을 받고 모두 지운 뒤 창을 닫는다", async ({ page }) => {
    await seed(page, "for (const t of ['하나', '둘', '셋']) await v.createNote('', t);");
    for (const title of ["하나", "둘", "셋"]) {
      await treeRow(page, title).click();
      await page.keyboard.press("Delete");
      await expect(treeRow(page, title)).toHaveCount(0);
    }
    await page.getByRole("button", { name: "휴지통" }).click();
    const trash = page.getByRole("dialog", { name: "휴지통" });
    await expect(trash.locator(".trash-entry")).toHaveCount(3);
    if (shotDir !== undefined) await page.screenshot({ path: `${shotDir}/h-trash2.png` });
    await trash.getByRole("button", { name: "휴지통 비우기" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("휴지통의 항목 3개를 모두 완전히 삭제할까요?");
    await confirm.getByRole("button", { name: "휴지통 비우기" }).click();
    await expect(trash).toBeHidden();
    await expect(statusBar(page)).toContainText("휴지통을 비웠습니다");
    await page.getByRole("button", { name: "휴지통" }).click();
    await expect(trash.getByText("휴지통이 비어 있습니다.")).toBeVisible();
  });
});

test.describe("버전 기록", () => {
  test("다른 프로그램이 고친 내용을 다시 읽은 것은 Ctrl+Z 로 무르고, 버전 기록에서 골라 되돌린다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '기록 노트'); await v.createNote('', '다른 노트');");
    await openNote(page, "기록 노트");
    await typeAtEnd(page, "내가 쓴 첫 글");
    await openNote(page, "다른 노트");
    await openNote(page, "기록 노트");
    await expect(editorBody(page)).toContainText("내가 쓴 첫 글");

    // 메모장으로 고친 것처럼 파일을 바꾼다
    const file = noteFile(vault, "기록-노트.html");
    const html = await readText(file);
    await writeFile(file, html.replace("내가 쓴 첫 글", "메모장이 바꾼 글"), "utf8");
    await expect(editorBody(page)).toContainText("메모장이 바꾼 글");
    await expect(statusBar(page)).toContainText("다른 곳에서 수정된 내용을 불러왔습니다");
    await editorBody(page).click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editorBody(page)).toContainText("내가 쓴 첫 글");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain("내가 쓴 첫 글");

    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+Shift+P");
    await page.keyboard.insertText("버전 기록");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "버전 기록" });
    // 맨 위 "지금 상태" 를 고른 채 열리고, 지금 상태로는 되돌릴 수 없다
    await expect(dialog.locator(".history-version").first()).toHaveText("지금 상태");
    await expect(dialog.locator(".history-version").first()).toHaveAttribute("aria-current", "true");
    await expect(dialog.getByRole("button", { name: "이 버전으로 되돌리기" })).toBeDisabled();
    await expect(dialog.locator(".history-list")).toContainText("외부 프로그램");
    await expect(dialog.locator(".history-list")).toContainText("나");
    if (shotDir !== undefined) await page.screenshot({ path: `${shotDir}/h-versions.png` });

    // 메모장이 바꾸기 전, 내가 쓴 버전을 골라 되돌린다
    const mine = dialog.locator(".history-version", { hasText: "나" }).last();
    await mine.click();
    await expect(dialog.locator(".history-preview")).toContainText("내가 쓴 첫 글");
    await dialog.getByRole("button", { name: "이 버전으로 되돌리기" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(statusBar(page)).toContainText("버전으로 되돌렸습니다");
    await expect(editorBody(page)).toContainText("내가 쓴 첫 글");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain("내가 쓴 첫 글");
  });
});

test.describe("버전 기록 미리보기", () => {
  test("다이어그램·수식·각주 번호를 노트처럼 그리고, 고칠 수는 없다", async ({ page }) => {
    await seed(
      page,
      "const r = await v.createNote('', '그림 노트'); const n = r.result.note; const h = await v.readNote(n.categoryPath, n.fileName); await v.saveNote(n.categoryPath, n.fileName, h.replace('</article>', '<p>옴의 법칙 <span data-math=\"V = IR\"></span> 이다<sup data-fn=\"1\">1</sup></p><figure data-diagram=\"mermaid\"><pre><code data-lang=\"mermaid\">flowchart TD\\n  A[리셋] --&gt; B[초기화]</code></pre><figcaption>부팅</figcaption></figure><section data-footnotes><ol><li id=\"fn-1\">교과서</li></ol></section></article>'));",
    );
    await openNote(page, "그림 노트");
    await treeRow(page, "그림 노트").click({ button: "right" });
    await page.getByRole("menuitem", { name: "버전 기록" }).click();
    const preview = page.getByRole("dialog", { name: "버전 기록" }).locator(".history-preview");
    await expect(preview.locator("figure[data-diagram] svg")).toHaveCount(1);
    await expect(preview.locator(".math-inline .katex")).toHaveCount(1);
    await expect(preview.locator(".footnote-ref")).toHaveText("1");
    // 보기만 한다: 크기 손잡이가 없고, 수식을 눌러도 입력창이 뜨지 않는다
    await expect(preview.locator("figure[data-diagram] .figure-resize-handle")).toHaveCount(0);
    await preview.locator(".math-inline").click();
    await expect(page.getByRole("textbox", { name: "LaTeX" })).toHaveCount(0);
  });
});

/** 문단 아홉과 그림 하나인 노트를 다른 프로그램이 두 번 고친다. 버전은 고친 뒤 상태 둘이 남는다(빈 노트는 남기지 않는다) */
async function twoExternalVersions(page: Page, vault: string): Promise<void> {
  await seed(page, "await v.createNote('', '비교 노트');");
  await openNote(page, "비교 노트");
  const file = noteFile(vault, "비교-노트.html");
  const image = '<figure data-img="img_0123456789ab"><img src="../assets/img_0123456789ab/composite.png" width="1" height="1"><figcaption>보드</figcaption></figure>';
  const body = (fifth: string): string => ["1", "2", "3", "4", fifth, "6", "7", "8", "9"].map((text) => `<p>문단 ${text}</p>`).join("") + image;
  const html = await readText(file);
  const noteId = /data-id="([^"]+)"/.exec(html)?.[1] ?? "";
  // 다른 프로그램이 고친 버전은 파일이 가라앉은 뒤 남는다. 남을 때까지 기다린다
  const versionCount = (): Promise<number> => page.evaluate(async (id) => (await window.devnote.vault.versions(id)).length, noteId);
  await writeFile(file, html.replace(/<\/h1>[\s\S]*<\/article>/, `</h1>${body("5")}</article>`), "utf8");
  await expect(editorBody(page)).toContainText("문단 9");
  await expect.poll(versionCount, { timeout: 10_000 }).toBe(1);
  await writeFile(file, html.replace(/<\/h1>[\s\S]*<\/article>/, `</h1>${body("다섯")}</article>`), "utf8");
  await expect(editorBody(page)).toContainText("문단 다섯");
  await expect.poll(versionCount, { timeout: 10_000 }).toBe(2);
  await treeRow(page, "비교 노트").click({ button: "right" });
  await page.getByRole("menuitem", { name: "버전 기록" }).click();
}

test.describe("버전 비교", () => {
  test("바뀐 줄을 옛 줄과 새 줄로 칠하고 먼 줄은 숨기며, 전체 보기는 그 버전 그대로 보이고, 복사에서 옛 줄을 뺀다", async ({ page, app, vault }) => {
    await twoExternalVersions(page, vault);
    const dialog = page.getByRole("dialog", { name: "버전 기록" });
    const preview = dialog.locator(".history-preview");
    await dialog.locator(".history-version", { hasText: "외부 프로그램" }).first().click();
    await expect(preview.locator(".diff-block-deleted")).toHaveText("문단 5");
    await expect(preview.locator(".diff-block-inserted")).toHaveText("문단 다섯");
    await expect(preview.locator(".diff-deleted")).toHaveText("5");
    await expect(preview.locator(".diff-inserted")).toHaveText("다섯");

    // 바뀐 줄 앞뒤 한 줄만 보이고, 숨긴 자리마다 구분선이 하나다
    const showFull = dialog.getByRole("button", { name: "전체 보기" });
    const showChanges = dialog.getByRole("button", { name: "바뀐 곳 보기" });
    await expect(showChanges).toHaveCount(0);
    await expect(preview.locator(".diff-gap")).toHaveCount(2);
    await expect(preview.getByText("문단 1", { exact: true })).toBeHidden();
    await expect(preview.getByText("문단 4", { exact: true })).toBeVisible();
    await expect(preview.getByText("문단 7", { exact: true })).toBeHidden();
    if (shotDir !== undefined) await dialog.screenshot({ path: `${shotDir}/h-diff.png` });

    // 전체 보기: 칠 없이 그 버전 그대로
    await showFull.click();
    await expect(showFull).toHaveCount(0);
    await expect(preview.locator(".diff-gap, .diff-block-deleted, .diff-block-inserted, .diff-deleted, .diff-inserted")).toHaveCount(0);
    await expect(preview.getByText("문단 1", { exact: true })).toBeVisible();
    await expect(preview.getByText("문단 다섯", { exact: true })).toBeVisible();
    await expect(preview.getByText("문단 5", { exact: true })).toHaveCount(0);

    // 바뀐 곳 보기에서 모두 골라 복사하면 숨긴 줄은 들어가고 옛 줄은 빠진다
    await showChanges.click();
    await expect(preview.locator(".diff-gap")).toHaveCount(2);
    await preview.locator(".ProseMirror").evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      document.getSelection()?.removeAllRanges();
      document.getSelection()?.addRange(range);
    });
    await page.keyboard.press("ControlOrMeta+c");
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain("문단 다섯");
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    expect(copied).toContain("문단 1");
    expect(copied).not.toMatch(/문단 5(?!\d)/);
  });

  test("바뀐 것이 없으면 노트 대신 한 줄로 알리고 전체 보기로 노트를 보이며, 가장 오래된 버전은 비교 없이 그린다", async ({ page, vault }) => {
    await twoExternalVersions(page, vault);
    const dialog = page.getByRole("dialog", { name: "버전 기록" });
    const preview = dialog.locator(".history-preview");
    const showFull = dialog.getByRole("button", { name: "전체 보기" });
    const showChanges = dialog.getByRole("button", { name: "바뀐 곳 보기" });
    await expect(preview.locator(".history-preview-notice")).toHaveText("마지막 버전과 같습니다.");
    await expect(preview.locator(".note-body")).toBeHidden();
    await showFull.click();
    await expect(preview.locator(".history-preview-notice")).toHaveCount(0);
    await expect(preview.getByText("문단 다섯", { exact: true })).toBeVisible();
    await showChanges.click();

    await dialog.locator(".history-version", { hasText: "외부 프로그램" }).last().click();
    await expect(preview.locator(".history-preview-notice")).toHaveCount(0);
    await expect(preview.getByText("문단 5", { exact: true })).toBeVisible();
    await expect(preview.locator(".diff-gap, .diff-block-deleted, .diff-block-inserted, .diff-deleted, .diff-inserted")).toHaveCount(0);
    await expect(showFull.or(showChanges)).toHaveCount(0);
  });
});

test.describe("버전 기록의 이미지 편집", () => {
  /** 이미지 하나를 붙여 저장한 노트에서 사각형을 그리고 나온다. 이미지 폴더 이름을 돌려준다 */
  async function editedImage(page: Page, vault: string, title: string): Promise<string> {
    await seed(page, `await v.createNote('', '${title}');`);
    await openNote(page, title);
    await typeAtEnd(page, "사진 위의 글");
    await page.keyboard.press("Enter");
    await pasteImage(page, 400, 200);
    await expect(editorBody(page).locator("figure img")).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, `${title.replaceAll(" ", "-")}.html`)), { timeout: 6000 }).toContain("data-img=");
    const folder = (await readdir(join(vault, "assets"))).find((name) => name.startsWith("img_")) ?? "";
    const savedAt = async () => /data-updated="([^"]+)"/.exec(await readText(noteFile(vault, `${title.replaceAll(" ", "-")}.html`)))?.[1];
    const before = await savedAt();
    await openImageEditor(page);
    await clickTool(page, "r");
    await drag(page, await imageBox(page, [400, 200]), [0.2, 0.2], [0.6, 0.7]);
    await leave(page);
    await expect.poll(() => markCount(vault, folder)).toBe(1);
    // 편집을 마치면 노트도 저장한다. 저장할 것이 남아 있으면 바깥 변경을 바로 읽지 않고 묻는다
    await expect.poll(savedAt, { timeout: 6000 }).not.toBe(before);
    return folder;
  }

  async function markCount(vault: string, folder: string): Promise<number> {
    return (JSON.parse(await readFile(join(vault, "assets", folder, "scene.json"), "utf8")) as { elements: unknown[] }).elements.length;
  }

  test("이미지 편집을 옛 그림과 새 그림으로 비교하고, 되돌리면 그림도 돌아온다. 제목은 미리보기에 없다", async ({ page, vault }) => {
    const folder = await editedImage(page, vault, "그림 버전");
    const composite = () => readFile(join(vault, "assets", folder, "composite.png"));
    const drawn = await composite();
    await treeRow(page, "그림 버전").click({ button: "right" });
    await page.getByRole("menuitem", { name: "버전 기록" }).click();
    const dialog = page.getByRole("dialog", { name: "버전 기록" });
    const preview = dialog.locator(".history-preview");
    const older = preview.locator("figure.diff-block-deleted img");
    const newer = preview.locator("figure.diff-block-inserted img");
    await expect(newer).toHaveAttribute("src", /^devnote-asset:/);
    // 지난 그림은 그때의 장면으로 다시 그린다
    await expect(older).toHaveAttribute("src", /^data:image\/png/);
    await expect.poll(() => older.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(400);
    // 더한 사각형(0.2~0.6, 0.2~0.7)의 자리를 새 그림에만 칠한다
    await expect(preview.locator("figure.diff-block-deleted .figure-scene-mark")).toHaveCount(0);
    const mark = preview.locator("figure.diff-block-inserted .figure-scene-mark");
    await expect(mark).toBeVisible();
    const [picture, marked] = [await newer.boundingBox(), await mark.boundingBox()];
    const ratio = (picture === null || marked === null ? [] : [(marked.x - picture.x) / picture.width, (marked.y - picture.y) / picture.height, marked.width / picture.width, marked.height / picture.height]);
    [0.2, 0.2, 0.4, 0.5].forEach((expected, index) => expect(Math.abs((ratio[index] ?? 9) - expected)).toBeLessThan(0.06));
    await expect(preview.locator("h1")).toHaveCount(0);
    await expect(dialog.locator(".history-header")).toContainText("그림 버전");
    if (shotDir !== undefined) await dialog.screenshot({ path: `${shotDir}/h-image-diff.png` });

    await dialog.locator(".history-version", { hasText: "나" }).first().click();
    await expect(preview.locator("figure img")).toHaveCount(1);
    await expect(preview.locator("figure img")).toHaveAttribute("src", /^data:image\/png/);
    await expect(dialog.locator(".history-footer-hint")).toHaveText("지금 내용은 버전으로 남겨 두고 바꿉니다.");
    if (shotDir !== undefined) await dialog.screenshot({ path: `${shotDir}/h-image-full.png` });
    await dialog.getByRole("button", { name: "이 버전으로 되돌리기" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(statusBar(page)).toContainText("버전으로 되돌렸습니다");
    await expect.poll(() => markCount(vault, folder)).toBe(0);
    expect((await composite()).equals(drawn)).toBe(false);
  });

  test("이미지를 고친 노트를 다른 프로그램이 고쳐 다시 읽어도 이미지 편집이 남고, 그 뒤에도 되돌릴 수 있다", async ({ page, vault }) => {
    const folder = await editedImage(page, vault, "밖에서 고침");
    const file = noteFile(vault, "밖에서-고침.html");
    await writeFile(file, (await readText(file)).replace("사진 위의 글", "메모장이 바꾼 글"), "utf8");
    await expect(editorBody(page)).toContainText("메모장이 바꾼 글");
    await typeAtEnd(page, "이어 쓴 글");
    await expect.poll(() => readText(file), { timeout: 6000 }).toContain("이어 쓴 글");
    expect(await markCount(vault, folder)).toBe(1);

    // 이어 쓴 글 → 다시 읽기 → 이미지 편집 순서로 무른다
    await expect
      .poll(async () => {
        await page.keyboard.press("ControlOrMeta+z");
        return markCount(vault, folder);
      })
      .toBe(0);
  });
});

test.describe("안 쓰는 이미지 정리", () => {
  const LONG_AGO = new Date("2020-01-01T00:00:00.000Z");
  const shown = "img_00000000000a";
  const unused = "img_00000000000b";
  const recent = "img_00000000000c";

  /** 이미지 폴더 하나. old 면 폴더와 파일을 오래전에 고친 것으로 둔다 */
  async function imageFolder(vault: string, imageId: string, old: boolean): Promise<void> {
    const folder = join(vault, "assets", imageId);
    await mkdir(folder, { recursive: true });
    for (const name of ["original.png", "scene.json", "composite.png"]) await writeFile(join(folder, name), "");
    if (!old) return;
    for (const name of await readdir(folder)) await utimes(join(folder, name), LONG_AGO, LONG_AGO);
    await utimes(folder, LONG_AGO, LONG_AGO);
  }

  test.use({
    prepareVault: {
      run: async (vault) => {
        await mkdir(join(vault, "notes"), { recursive: true });
        const note = [
          "<!-- devnote v1 -->",
          '<article data-id="n_00000000000a" data-created="2026-01-01T00:00:00.000Z" data-updated="2026-01-01T00:00:00.000Z">',
          "  <h1>그림 노트</h1>",
          `  <figure data-img="${shown}"><img src="../assets/${shown}/composite.png" width="1" height="1"><figcaption></figcaption></figure>`,
          "</article>",
          "",
        ];
        await writeFile(join(vault, "notes", "그림 노트.html"), note.join("\n"), "utf8");
        await imageFolder(vault, shown, true);
        await imageFolder(vault, unused, true);
        await imageFolder(vault, recent, false);
      },
    },
  });

  test("Vault 를 열면 노트가 가리키지 않고 7일 넘게 손대지 않은 이미지 폴더를 휴지통으로 보낸다", async ({ page, vault }) => {
    await expect(treeRow(page, "그림 노트")).toBeVisible();
    const trashed = (): string[] => (existsSync(join(vault, ".test-trash")) ? readdirSync(join(vault, ".test-trash")) : []);
    await expect.poll(trashed).toEqual([expect.stringMatching(new RegExp(`-${unused}$`))]);
    expect(existsSync(join(vault, "assets", shown))).toBe(true);
    expect(existsSync(join(vault, "assets", recent))).toBe(true);
  });
});
