import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test as base, type ElectronApplication, type Page } from "@playwright/test";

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
      if (settings !== undefined) await writeFile(join(profile, "settings.json"), JSON.stringify(settings));
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[0] !== "DEVNOTE_VAULT" && entry[1] !== undefined,
        ),
      );
      const app = await electron.launch({
        args: [".", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
        env: { ...env, DEVNOTE_USER_DATA: profile, DEVNOTE_TRASH: join(home, "trash") },
      });
      apps.push(app);
      return { app, page: await app.firstWindow() };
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
    // 개발 실행의 기본 위치(.dev-vault)는 이미 Vault 라 여는 단추로 보인다
    await expect(page.getByRole("button", { name: "이 Vault 열기" })).toBeVisible();
    await expect(page.getByText("이미 DevNote Vault입니다. 그대로 엽니다.")).toBeVisible();

    const folder = join(home, "새 Vault");
    await answerFolderDialog(app, folder);
    await page.getByRole("button", { name: "위치 바꾸기…" }).click();
    await expect(page.getByText(folder, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "만들기" }).click();

    await expect(page.locator(".tree-panel")).toBeVisible();
    await expect(page.locator(".top-bar-vault")).toHaveText("새 Vault");
    await expect.poll(() => savedVaultPath(home)).toBe(folder);
    expect(JSON.parse(await readFile(join(folder, "vault.json"), "utf8")).schemaVersion).toBe(1);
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
