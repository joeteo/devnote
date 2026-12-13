import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type Page } from "@playwright/test";
import { parseReleaseNotes } from "../../src/shared/release-notes.js";
import { APP_VERSION, TEST_APP_SWITCHES, closeApp, editorBody, expect, fitTestWindow, openNote, seed, test, treeRow } from "./app.js";

/** 업데이트 뒤 새 기능 안내(설계서 13.1절) */

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** 지금 버전의 한국어 노트에 주요 변경이 있으면 안내가 뜬다. 작은 수정만 있는 판은 뜨지 않는다 */
const ANNOUNCED = parseReleaseNotes(readFileSync(join(PROJECT_ROOT, "release-notes", APP_VERSION, "ko.md"), "utf8")).highlights.length > 0;

const whatsNew = (page: Page) => page.getByRole("complementary", { name: "새 기능" });
const outlinePanel = (page: Page) => page.getByRole("complementary", { name: "보조 패널" });

async function savedSettings(vault: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(vault, ".profile", "settings.json"), "utf8")) as Record<string, unknown>;
}

/** 패널이 받을 안내가 남아 있지 않다. 화면이 이미 받았으면 그 결과가 패널에 보인다 */
async function expectNothingAnnounced(page: Page): Promise<void> {
  expect(await page.evaluate(() => window.devnote.app.takeWhatsNew())).toBeNull();
  await expect(whatsNew(page)).toHaveCount(0);
}

test.describe("새 기능 안내", () => {
  test("0.2.2 이하에서 올라오면 지난 노트를 연 채 새 기능을 보이고, 다른 노트를 열면 닫는다", async ({ app, page, vault }) => {
    test.skip(!ANNOUNCED, `${APP_VERSION} 노트에 주요 변경이 없어 안내하지 않는 판이다`);
    await seed(page, "await v.createNote('', '읽던 노트'); await v.createNote('', '다른 노트');");
    await openNote(page, "읽던 노트");
    await expect.poll(async () => Object.keys((await savedSettings(vault))["lastNoteByVault"] as object).length).toBe(1);
    await expect(whatsNew(page)).toHaveCount(0);
    await closeApp(app);

    // 0.2.2 는 지난 실행 버전을 적지 않았다
    const { lastRunVersion: _written, ...older } = await savedSettings(vault);
    await writeFile(join(vault, ".profile", "settings.json"), JSON.stringify(older));
    const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[1] !== undefined));
    const updated = await electron.launch({
      cwd: PROJECT_ROOT,
      args: [".", ...TEST_APP_SWITCHES],
      env: { ...env, DEVNOTE_VAULT: vault, DEVNOTE_USER_DATA: join(vault, ".profile"), DEVNOTE_TRASH: join(vault, ".test-trash") },
    });
    try {
      const next = await updated.firstWindow();
      await fitTestWindow(updated);
      await expect(editorBody(next)).toBeVisible();
      await expect(next.locator(".note-title")).toHaveValue("읽던 노트");
      const panel = whatsNew(next);
      await expect(panel.getByRole("region", { name: `DevNote ${APP_VERSION}` })).toBeVisible();
      await expect(panel.locator(".whats-new-title").first()).toBeVisible();
      expect((await savedSettings(vault))["lastRunVersion"]).toBe(APP_VERSION);

      // 패널 안이나 본문을 눌러도 닫히지 않고, 다른 노트를 열면 목차로 돌아간다
      await panel.locator(".whats-new-text").first().click();
      await expect(panel).toBeVisible();
      await editorBody(next).click();
      await expect(panel).toBeVisible();
      await treeRow(next, "다른 노트").click();
      await expect(panel).toHaveCount(0);
      await expect(outlinePanel(next).getByText("목차", { exact: true })).toBeVisible();
    } finally {
      await closeApp(updated);
    }
  });

  test.describe("긴 안내", () => {
    test.use({ profileSettings: { lastRunVersion: "0.2.2" } });

    test("패널 높이를 넘으면 제목 줄은 그대로 두고 내용만 스크롤한다", async ({ page }) => {
      test.skip(!ANNOUNCED, `${APP_VERSION} 노트에 주요 변경이 없어 안내하지 않는 판이다`);
      const panel = whatsNew(page);
      await expect(panel).toBeVisible();
      // 패널을 낮춰 어떤 길이의 노트든 패널 높이를 넘게 한다
      await page.addStyleTag({ content: ".side-panel.whats-new { height: 280px; }" });
      const body = panel.locator(".whats-new-body");
      await expect(body).toBeInViewport({ ratio: 1 });
      await expect.poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
      const link = panel.getByRole("button", { name: "GitHub에서 모든 변경 사항 보기" });
      await expect(link).not.toBeInViewport();
      if (process.env["SHOTS"] !== undefined) await panel.screenshot({ path: `${process.env["SHOTS"]}/before-scroll.png` });
      await body.hover();
      await page.mouse.wheel(0, 5000);
      await expect(link).toBeInViewport();
      await expect(panel.getByRole("button", { name: "닫기" })).toBeInViewport();
      if (process.env["SHOTS"] !== undefined) await panel.screenshot({ path: `${process.env["SHOTS"]}/scrolled.png` });
    });
  });

  test.describe("처음 설치", () => {
    test.use({ profileSettings: null });

    test("설정 파일이 없으면 띄우지 않고 지금 버전을 적어 둔다", async ({ page, vault }) => {
      await expect.poll(async () => (await savedSettings(vault))["lastRunVersion"]).toBe(APP_VERSION);
      await expectNothingAnnounced(page);
    });
  });

  test.describe("이미 본 버전", () => {
    test("지난 실행 버전이 지금 버전이면 띄우지 않는다", async ({ page }) => {
      await expectNothingAnnounced(page);
    });
  });

  test.describe("알림을 끈 사용자", () => {
    test.use({ profileSettings: { lastRunVersion: "0.2.2", showWhatsNew: false } });

    test("업데이트 뒤에도 띄우지 않고, 설정 > 정보의 [보기] 로 접은 패널에서도 다시 본다", async ({ page, vault }) => {
      test.skip(!ANNOUNCED, `${APP_VERSION} 노트에 주요 변경이 없어 안내하지 않는 판이다`);
      await expectNothingAnnounced(page);
      expect((await savedSettings(vault))["lastRunVersion"]).toBe(APP_VERSION);

      await outlinePanel(page).getByRole("button", { name: "패널 접기" }).click();
      await expect(page.locator(".side-panel.collapsed")).toBeVisible();
      await page.getByRole("button", { name: "설정" }).click();
      const dialog = page.getByRole("dialog", { name: "설정" });
      await dialog.getByRole("button", { name: "정보" }).click();
      await expect(dialog.getByRole("switch", { name: "업데이트 후 새 기능 보기" })).toHaveAttribute("aria-checked", "false");
      // 분류 목록의 "보기"(설정 > 보기)가 아니라 정보 화면의 [보기]
      await dialog.getByRole("main").getByRole("button", { name: "보기", exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(whatsNew(page).getByRole("region", { name: `DevNote ${APP_VERSION}` })).toBeVisible();

      // 닫으면 접어 둔 패널로 돌아간다
      await whatsNew(page).getByRole("button", { name: "닫기" }).click();
      await expect(whatsNew(page)).toHaveCount(0);
      await expect(page.locator(".side-panel.collapsed")).toBeVisible();
    });
  });
});
