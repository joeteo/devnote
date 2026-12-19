import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test as base, type ElectronApplication, type Page } from "@playwright/test";
import { TEST_APP_SWITCHES, fitTestWindow, testProfileSettings } from "./app.js";

/**
 * 첫 실행 첫 화면(설계서 13절). 다른 시험과 달리 DEVNOTE_VAULT 를 주지 않고 프로필(settings.json)만으로 띄운다.
 */
interface Fixtures {
  readonly home: string;
  readonly launch: (settings?: Record<string, unknown>) => Promise<{ app: ElectronApplication; page: Page }>;
}

const test = base.extend<Fixtures>({
  home: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), "devnote-welcome-"));
    await use(directory);
    await rm(directory, { recursive: true, force: true });
  },
  launch: async ({ home }, use) => {
    const apps: ElectronApplication[] = [];
    await use(async (settings) => {
      const profile = join(home, "profile");
      await mkdir(profile, { recursive: true });
      await writeFile(join(profile, "settings.json"), JSON.stringify({ ...testProfileSettings(), ...settings }));
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[0] !== "DEVNOTE_VAULT" && entry[1] !== undefined,
        ),
      );
      const app = await electron.launch({
        args: [".", ...TEST_APP_SWITCHES],
        env: { ...env, DEVNOTE_USER_DATA: profile, DEVNOTE_TRASH: join(home, "trash") },
      });
      apps.push(app);
      const page = await app.firstWindow();
      await fitTestWindow(app);
      return { app, page };
    });
    for (const app of apps) await app.close().catch(() => undefined);
  },
});

/** 다음 폴더 고르기 창이 이 폴더를 고른 것으로 한다 */
async function answerFolderDialog(app: ElectronApplication, folder: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [picked] })) as typeof dialog.showOpenDialog;
  }, folder);
}

async function savedVaultPath(home: string): Promise<unknown> {
  return JSON.parse(await readFile(join(home, "profile", "settings.json"), "utf8")).vaultPath;
}

test.describe("첫 화면", () => {
  test("처음 실행하면 Vault 를 고르게 하고, 위치를 바꿔 만들면 그 Vault 로 앱이 열린다", async ({ home, launch }) => {
    const { app, page } = await launch();
    await expect(page.getByRole("heading", { name: "DevNote" })).toBeVisible();
    await expect(page.locator(".tree-panel")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "설정" })).toHaveCount(0);
    await page.screenshot({ path: "test-results/welcome.png" });
    // 기본 위치(개발 실행은 코드 폴더의 .dev-vault)는 PC 마다 Vault 이기도 아니기도 해서 보지 않는다. 고른 위치로 시험한다

    const folder = join(home, "새 Vault");
    await answerFolderDialog(app, folder);
    await page.getByRole("button", { name: "위치 바꾸기…" }).click();
    await expect(page.getByText(folder, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "만들기" }).click();

    await expect(page.locator(".tree-panel")).toBeVisible();
    await expect(page.locator(".top-bar-vault")).toHaveText("새 Vault");
    await expect.poll(() => savedVaultPath(home)).toBe(folder);
    expect(JSON.parse(await readFile(join(folder, "vault.json"), "utf8")).schemaVersion).toBe(1);

    // 새 Vault 에는 샘플 노트가 있다. 형식 검사를 지나 편집할 수 있게 열리고, 그림·다이어그램이 그려진다
    await page.locator(".tree-row").filter({ hasText: "시작하기" }).first().click();
    await page.locator(".tree-row").filter({ hasText: "DevNote 둘러보기" }).click();
    const body = page.locator(".note-body .ProseMirror");
    await expect(body).toHaveAttribute("contenteditable", "true");
    await expect(body.locator("figure img").first()).toHaveJSProperty("complete", true);
    expect(await body.locator("figure img").first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    // 흐름도·시퀀스·패킷·레지스터·타이밍
    await expect(body.locator("figure[data-diagram] svg")).toHaveCount(5);
    // 버튼 링크와 본문 링크가 같은 노트를 가리킨다
    await expect(body.locator('a[href^="note://"]')).toHaveText(["노트 링크와 백링크", "노트 링크와 백링크"]);
  });

  test("경로가 길면 짧은 위치를 권한다", async ({ home, launch }) => {
    const { app, page } = await launch();
    await answerFolderDialog(app, join(home, "아주".repeat(20), "깊은".repeat(20), "DevNote"));
    await page.getByRole("button", { name: "위치 바꾸기…" }).click();
    await expect(page.getByText("경로가 깁니다.", { exact: false })).toBeVisible();
  });

  test("기존 Vault 를 고르면 그 Vault 를 연다. 이미 Vault 인 위치를 고르면 단추가 '이 Vault 열기' 가 된다", async ({ home, launch }) => {
    const existing = join(home, "쓰던 Vault");
    await mkdir(existing, { recursive: true });
    await writeFile(join(existing, "vault.json"), JSON.stringify({ schemaVersion: 1, createdAt: "2026-12-01T00:00:00.000Z" }));
    const { app, page } = await launch();

    await answerFolderDialog(app, existing);
    await page.getByRole("button", { name: "위치 바꾸기…" }).click();
    await expect(page.getByRole("button", { name: "이 Vault 열기" })).toBeVisible();

    await page.getByRole("button", { name: "폴더 고르기…" }).click();
    await expect(page.locator(".tree-panel")).toBeVisible();
    await expect(page.locator(".top-bar-vault")).toHaveText("쓰던 Vault");
    await expect.poll(() => savedVaultPath(home)).toBe(existing);
    // 샘플 노트는 새로 만드는 Vault 에만 넣는다
    expect(existsSync(join(existing, "notes", "시작하기"))).toBe(false);
  });

  test("지난번 Vault 를 찾지 못하면 그 자리에 새로 만들지 않고 알린다", async ({ home, launch }) => {
    const gone = join(home, "빠진 드라이브", "DevNote");
    const { page } = await launch({ vaultPath: gone });
    await expect(page.getByText("지난번에 쓰던 Vault를 찾을 수 없습니다.")).toBeVisible();
    await expect(page.getByText(gone, { exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/welcome-missing.png" });

    await page.getByRole("button", { name: "다시 찾기" }).click();
    await expect(page.getByText("아직 찾을 수 없습니다.", { exact: false })).toBeVisible();
    const { existsSync } = await import("node:fs");
    expect(existsSync(gone)).toBe(false);
  });

  test("지난번 Vault 가 더 새 버전의 DevNote 로 저장됐으면 열지 않고 업데이트를 안내한다", async ({ home, launch }) => {
    const newer = join(home, "새 형식 Vault");
    await mkdir(newer, { recursive: true });
    await writeFile(join(newer, "vault.json"), JSON.stringify({ schemaVersion: 99, createdAt: "2026-12-01T00:00:00.000Z" }));
    const { page } = await launch({ vaultPath: newer });
    await expect(page.getByText("지난번에 쓰던 Vault는 더 새 버전의 DevNote로 저장됐습니다.")).toBeVisible();
    await expect(page.locator(".tree-panel")).toHaveCount(0);
    await page.screenshot({ path: "test-results/welcome-too-new.png" });
  });
});
