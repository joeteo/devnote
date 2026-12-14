import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { caretKeys, editorBody, expect, noteFile, openedFilesLog, openNote, readText, seed, statusBar, test, typeAtEnd } from "./app.js";
import type { Page } from "@playwright/test";

const ONE_NOTE = "await v.createNote('', '회로 메모');";
const DATASHEET = join("datasheets", "STM32 F4.pdf");

test.use({
  prepareVault: {
    run: async (vault) => {
      await mkdir(join(vault, "datasheets"), { recursive: true });
      await writeFile(join(vault, DATASHEET), "%PDF-1.4", "utf8");
      await mkdir(join(vault, "tools"), { recursive: true });
      await writeFile(join(vault, "tools", "setup.exe"), "MZ", "utf8");
      await mkdir(join(vault, "측정 데이터"), { recursive: true });
    },
  },
});

/** Ctrl+K 입력칸에 경로를 넣고 "파일 링크 넣기" 줄을 고른다 */
async function linkPath(page: Page, path: string): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("textbox", { name: "링크 주소, 파일 경로 또는 노트 제목" }).fill(path);
  const option = page.getByRole("listbox", { name: "링크 대상" }).getByRole("option");
  await expect(option).toContainText("파일 링크 넣기");
  await page.keyboard.press("Enter");
}

async function openedLines(vault: string): Promise<string[]> {
  return (await readText(openedFilesLog(vault)).catch(() => "")).split("\n").filter((line) => line !== "");
}

test.describe("파일 링크", () => {
  test("Ctrl+K 에 Vault 안 경로를 붙이면 Vault 기준 경로로 저장하고, Ctrl+클릭으로 연다", async ({ page, vault }) => {
    await seed(page, ONE_NOTE);
    await openNote(page, "회로 메모");
    await typeAtEnd(page, "자료: ");
    await linkPath(page, join(vault, DATASHEET));

    const link = editorBody(page).locator("a[data-file]");
    await expect(link).toHaveText("STM32 F4.pdf");
    await expect(link.locator(".file-link-first")).toHaveCount(1);
    await expect.poll(() => readText(noteFile(vault, "회로-메모.html")), { timeout: 6000 }).toContain(
      '<a data-file="datasheets/STM32 F4.pdf" href="../datasheets/STM32%20F4.pdf">STM32 F4.pdf</a>',
    );

    await link.hover();
    await expect(page.getByRole("tooltip")).toContainText(join(vault, DATASHEET));

    await link.click({ modifiers: ["ControlOrMeta"] });
    await expect.poll(() => openedLines(vault)).toEqual([`open ${join(vault, DATASHEET)}`]);
  });

  test("탐색기에서 복사한 따옴표 경로도 받고, 없는 파일은 취소선이며 열면 알린다", async ({ page, vault }) => {
    await seed(page, ONE_NOTE);
    await openNote(page, "회로 메모");
    await typeAtEnd(page, "회로도: ");
    const missing = join(`${vault}-없음`, "회로도 v2.pdf");
    await linkPath(page, `"${missing}"`);

    const link = editorBody(page).locator("a[data-file]");
    await expect(link).toHaveText("회로도 v2.pdf");
    await expect(link.locator(".file-link.broken")).toHaveCount(1);
    await link.click({ modifiers: ["ControlOrMeta"] });
    await expect(statusBar(page)).toContainText("파일을 찾을 수 없습니다.");
    expect(await openedLines(vault)).toEqual([]);
  });

  test("허용 목록 밖의 파일은 열기 전에 묻는다", async ({ page, vault }) => {
    await seed(page, ONE_NOTE);
    await openNote(page, "회로 메모");
    await typeAtEnd(page, "설치: ");
    const setup = join(vault, "tools", "setup.exe");
    await linkPath(page, setup);

    const link = editorBody(page).locator("a[data-file]");
    await link.click({ modifiers: ["ControlOrMeta"] });
    const dialog = page.getByRole("alertdialog", { name: "이 파일은 프로그램일 수 있습니다" });
    await expect(dialog).toContainText("setup.exe");
    await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused();
    await dialog.getByRole("button", { name: "취소" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await openedLines(vault)).toEqual([]);

    await link.click({ modifiers: ["ControlOrMeta"] });
    await dialog.getByRole("button", { name: "열기" }).click();
    await expect.poll(() => openedLines(vault)).toEqual([`open ${setup}`]);
  });

  test("글자를 골라 두고 경로를 붙이면 그 글자에 파일 링크가 걸린다", async ({ app, page, vault }) => {
    await seed(page, ONE_NOTE);
    await openNote(page, "회로 메모");
    await typeAtEnd(page, "측정값");
    await page.keyboard.press(caretKeys.selectToLineStart);
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), join(vault, "측정 데이터"));
    await page.keyboard.press("ControlOrMeta+v");

    const link = editorBody(page).locator("a[data-file]");
    await expect(link).toHaveText("측정값");
    await expect(link).toHaveAttribute("data-file", "측정 데이터");
    // 폴더는 폴더 아이콘
    await expect(link.locator(".file-link-first.folder")).toHaveCount(1);
  });

  test("우클릭으로 폴더에서 보고 전체 경로를 복사한다", async ({ app, page, vault }) => {
    await seed(page, ONE_NOTE);
    await openNote(page, "회로 메모");
    await typeAtEnd(page, "자료: ");
    await linkPath(page, join(vault, DATASHEET));

    const link = editorBody(page).locator("a[data-file]");
    await link.click({ button: "right" });
    await page.getByRole("menuitem", { name: "폴더에서 보기" }).click();
    await expect.poll(() => openedLines(vault)).toEqual([`reveal ${join(vault, DATASHEET)}`]);

    await link.click({ button: "right" });
    await page.getByRole("menuitem", { name: "경로 복사" }).click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(join(vault, DATASHEET));
  });

  test.describe("파일 고르기", () => {
    test.use({ pickFile: DATASHEET });

    test("입력칸 옆 폴더 단추로 고른 파일을 이름 글자로 넣는다", async ({ page }) => {
      await seed(page, ONE_NOTE);
      await openNote(page, "회로 메모");
      await typeAtEnd(page, "자료: ");
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("button", { name: "파일 고르기" }).click();
      const link = editorBody(page).locator("a[data-file]");
      await expect(link).toHaveText("STM32 F4.pdf");
      await expect(link).toHaveAttribute("data-file", "datasheets/STM32 F4.pdf");
    });
  });
});
