import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editorBody, expect, openNote, seed, test, treeRow } from "./app.js";

test.describe("설정", () => {
  test("모양: 테마·본문 글꼴·글자 크기를 드롭다운으로 바꾸면 바로 적용되고, 글꼴·크기는 Vault 에 남는다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '보기');");
    await openNote(page, "보기");
    await editorBody(page).click();
    await page.keyboard.insertText("본문 글");

    await page.getByRole("button", { name: "설정" }).click();
    const dialog = page.getByRole("dialog", { name: "설정" });
    await dialog.getByRole("button", { name: "모양" }).click();

    await dialog.getByRole("button", { name: "테마" }).click();
    await page.getByRole("listbox", { name: "테마" }).getByRole("option", { name: "다크" }).click();
    await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe("dark");

    await dialog.getByRole("button", { name: "본문 글자 크기" }).click();
    await page.getByRole("listbox", { name: "본문 글자 크기" }).getByRole("option", { name: "18" }).click();
    await expect(editorBody(page)).toHaveCSS("font-size", "18px");

    // 글꼴은 찾기 칸에 몇 글자 치고 Enter
    await dialog.getByRole("button", { name: "본문 글꼴" }).click();
    await page.getByRole("searchbox", { name: "본문 글꼴 찾기" }).fill("Noto Serif");
    await page.keyboard.press("Enter");
    await expect(editorBody(page)).toHaveCSS("font-family", /Noto Serif KR/);

    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, "vault.json"), "utf8")).appearance)
      .toEqual({ bodyFont: "Noto Serif KR", bodyFontSize: 18 });

    // Esc 는 열린 목록이 없으면 설정 창을 닫는다
    await expect(page.getByRole("listbox", { name: "본문 글꼴" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.evaluate("location.reload()");
    await openNote(page, "보기");
    await expect(editorBody(page)).toHaveCSS("font-size", "18px");
  });

  test("일반: Vault 위치를 보이고, 다른 폴더를 열면 그 Vault 로 바뀐다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '처음 Vault 노트');");
    await page.getByRole("button", { name: "설정" }).click();
    const dialog = page.getByRole("dialog", { name: "설정" });
    await expect(dialog.getByText(vault)).toBeVisible();

    // 폴더 고르기 창 대신 새 폴더를 돌려준다
    const other = await mkdtemp(join(tmpdir(), "devnote-other-"));
    await app.evaluate(({ dialog: native }, folder) => {
      native.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof native.showOpenDialog;
      native.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as typeof native.showMessageBox;
    }, other);
    await dialog.getByRole("button", { name: "다른 Vault 열기…" }).click();

    await expect(page.locator(".top-bar-vault")).toHaveText(other.split(/[\\/]/).pop() ?? "");
    await expect(treeRow(page, "처음 Vault 노트")).toHaveCount(0);
    await expect.poll(async () => JSON.parse(await readFile(join(vault, ".profile", "settings.json"), "utf8")).vaultPath).toBe(other);
    await expect.poll(async () => (await readFile(join(other, "vault.json"), "utf8")).includes("schemaVersion")).toBe(true);
  });

  test("툴바에 글꼴·글자 크기 선택이 없다", async ({ page }) => {
    await seed(page, "await v.createNote('', '툴바');");
    await openNote(page, "툴바");
    await expect(page.getByRole("button", { name: "글꼴" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "글자 크기" })).toHaveCount(0);
  });
});
