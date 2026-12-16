import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator } from "@playwright/test";
import { editorBody, expect, openNote, seed, statusBar, test, treeRow } from "./app.js";

test.describe("설정", () => {
  test("모양: 테마·본문 글꼴·글자 크기·줄 간격·제목 위 여백을 드롭다운으로 바꾸면 바로 적용되고, 테마 밖은 Vault 에 남는다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '보기');");
    await openNote(page, "보기");
    await editorBody(page).click();
    await page.keyboard.insertText("본문 글");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("둘째 줄");
    await page.keyboard.press("Enter");
    await page.keyboard.type("# 제목");
    // 글 줄끼리는 블로그 편집기처럼 간격 없이 붙는다
    await expect(editorBody(page).locator("p").nth(1)).toHaveCSS("margin-top", "0px");

    await page.getByRole("button", { name: "설정" }).click();
    const dialog = page.getByRole("dialog", { name: "설정" });
    await dialog.getByRole("button", { name: "모양" }).click();

    await dialog.getByRole("button", { name: "테마" }).click();
    await page.getByRole("listbox", { name: "테마" }).getByRole("option", { name: "다크" }).click();
    await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe("dark");

    await dialog.getByRole("button", { name: "본문 글자 크기" }).click();
    await page.getByRole("listbox", { name: "본문 글자 크기" }).getByRole("option", { name: "18" }).click();
    await expect(editorBody(page)).toHaveCSS("font-size", "18px");

    // 줄 간격 보통은 본문 크기의 1.75 배, 제목 1 위 여백 보통은 본문 크기의 2 배다
    const lineHeight = (): Promise<number> => editorBody(page).locator("p").first().evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
    const headingGap = (): Promise<number> => editorBody(page).locator("h2").evaluate((element) => parseFloat(getComputedStyle(element).marginTop));
    await expect.poll(lineHeight).toBeCloseTo(31.5, 1);
    await expect.poll(headingGap).toBeCloseTo(36, 1);

    await dialog.getByRole("button", { name: "줄 간격" }).click();
    await page.getByRole("listbox", { name: "줄 간격" }).getByRole("option", { name: "넓게", exact: true }).click();
    await expect.poll(lineHeight).toBeCloseTo(35.1, 1);
    await dialog.getByRole("button", { name: "제목 위 여백" }).click();
    await page.getByRole("listbox", { name: "제목 위 여백" }).getByRole("option", { name: "아주 넓게" }).click();
    await expect.poll(headingGap).toBeCloseTo(57.6, 1);

    // 글꼴은 이 PC 에 설치된 것 중에서 고른다. 찾기 칸에 몇 글자 치고 Enter
    await dialog.getByRole("button", { name: "본문 글꼴" }).click();
    const options = page.getByRole("listbox", { name: "본문 글꼴" }).getByRole("option");
    await expect(options.first()).toHaveText("Pretendard (기본)");
    const installed = (await options.count()) > 1 ? ((await options.nth(1).textContent()) ?? "") : null;
    if (installed === null) {
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("searchbox", { name: "본문 글꼴 찾기" }).fill(installed);
      await page.keyboard.press("Enter");
      await expect.poll(() => editorBody(page).evaluate((element) => getComputedStyle(element).fontFamily)).toContain(installed);
    }

    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, "vault.json"), "utf8")).appearance)
      .toEqual({ bodyFont: installed, bodyFontSize: 18, lineSpacing: "wide", headingSpacing: "extraWide" });

    // Esc 는 열린 목록이 없으면 설정 창을 닫는다
    await expect(page.getByRole("listbox", { name: "본문 글꼴" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // 다시 읽은 뒤에도 제목이 남아 있어야 여백을 잰다
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });
    await page.evaluate("location.reload()");
    await openNote(page, "보기");
    await expect(editorBody(page)).toHaveCSS("font-size", "18px");
    await expect.poll(lineHeight).toBeCloseTo(35.1, 1);
    await expect.poll(headingGap).toBeCloseTo(57.6, 1);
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

  test("머리줄을 끌면 창이 옮겨지고 앱 창 밖으로는 나가지 않는다. 옮기면 어두운 바탕이 걷히고 드롭다운이 제자리에 뜬다. 다시 열면 처음대로다", async ({ page }) => {
    const open = () => page.getByRole("button", { name: "설정" }).click();
    const dialog = page.getByRole("dialog", { name: "설정" });
    const boxOf = async (target: Locator) => (await target.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    const dragBy = async (dx: number, dy: number): Promise<void> => {
      const header = await boxOf(dialog.locator(".settings-header"));
      await page.mouse.move(header.x + 100, header.y + 20);
      await page.mouse.down();
      await page.mouse.move(header.x + 100 + dx, header.y + 20 + dy, { steps: 4 });
      await page.mouse.up();
    };
    const backdrop = page.locator(".settings-backdrop");
    const dimmed = "rgba(0, 0, 0, 0.28)";
    await open();
    const centered = await boxOf(dialog);
    await dragBy(0, 0);
    await expect(backdrop).toHaveCSS("background-color", dimmed);
    await dragBy(-40, 24);
    await expect(backdrop).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const moved = await boxOf(dialog);
    expect([moved.x - centered.x, moved.y - centered.y]).toEqual([-40, 24]);

    await dialog.getByRole("button", { name: "모양" }).click();
    const theme = dialog.getByRole("button", { name: "테마" });
    await theme.click();
    const list = await boxOf(page.getByRole("listbox", { name: "테마" }));
    const trigger = await boxOf(theme);
    expect(Math.abs(list.x + list.width - (trigger.x + trigger.width))).toBeLessThan(40);
    await page.keyboard.press("Escape");
    if ((await dialog.count()) === 0) await open();

    await dragBy(-5000, 5000);
    const corner = await boxOf(dialog);
    const area = await boxOf(backdrop);
    expect(Math.abs(corner.x - area.x)).toBeLessThan(1);
    expect(Math.abs(corner.y + corner.height - (area.y + area.height))).toBeLessThan(1);

    await dialog.getByRole("button", { name: "닫기" }).click();
    await open();
    expect(await boxOf(dialog)).toEqual(centered);
    await expect(backdrop).toHaveCSS("background-color", dimmed);
  });

  test("툴바에 글꼴·글자 크기 선택이 없다", async ({ page }) => {
    await seed(page, "await v.createNote('', '툴바');");
    await openNote(page, "툴바");
    await expect(page.getByRole("button", { name: "글꼴" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "글자 크기" })).toHaveCount(0);
  });
test("정보: 버전·업데이트·라이선스를 보이고, 자동 업데이트 스위치는 설정에 남는다", async ({ page, vault }) => {
    await page.getByRole("button", { name: "설정" }).click();
    const dialog = page.getByRole("dialog", { name: "설정" });
    await dialog.getByRole("button", { name: "정보" }).click();

    const version = JSON.parse(await readFile("package.json", "utf8")).version as string;
    const platform = ({ win32: "Windows", darwin: "macOS", linux: "Linux" } as Record<string, string>)[process.platform];
    await expect(dialog.getByText(`버전 ${version} · ${platform}`)).toBeVisible();
    // 설치본이 아니라 확인하지 않는다(시험에서 네트워크로 나가지 않는다)
    await expect(dialog.getByText("개발 실행에서는 업데이트를 확인하지 않습니다.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "업데이트 확인" })).toBeDisabled();
    await expect(dialog.getByText("© 2026 Jo SooHyun")).toBeVisible();

    const autoUpdate = dialog.getByRole("switch", { name: "자동으로 업데이트" });
    await expect(autoUpdate).toHaveAttribute("aria-checked", "true");
    await autoUpdate.click();
    await expect(autoUpdate).toHaveAttribute("aria-checked", "false");
    await expect
      .poll(async () => JSON.parse(await readFile(join(vault, ".profile", "settings.json"), "utf8")).autoUpdate)
      .toBe(false);

    await dialog.getByRole("button", { name: "라이선스 보기" }).click();
    const licenses = dialog;
    await licenses.getByRole("button", { name: /^DevNote/ }).click();
    await expect(licenses.getByText("Copyright (c) 2026 Jo SooHyun")).toBeVisible();
    await licenses.getByRole("textbox", { name: "오픈소스 찾기" }).fill("excalidraw");
    const row = licenses.getByRole("button", { name: /@excalidraw\/excalidraw/ });
    await row.click();
    await expect(licenses.getByText("Copyright (c) 2020 Excalidraw")).toBeVisible();
    await page.screenshot({ path: "test-results/about-licenses.png" });

    // Esc 는 설정 창을 닫기 전에 정보로 돌아간다
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("button", { name: "라이선스 보기" })).toBeVisible();
    await page.screenshot({ path: "test-results/about.png" });
  });
});

