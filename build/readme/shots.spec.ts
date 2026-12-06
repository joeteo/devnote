import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { TEST_APP_SWITCHES, closeApp, editorBody, expect, test } from "../../tests/e2e/app.js";
import { chooseTool, drag, imageBox, leave, openImageEditor } from "../../tests/e2e/image-editor-kit.js";
import { MAIN_TITLE, SAMPLE_FOLDER } from "../sample-vault/content.js";

/**
 * README 의 화면 캡처와 움직이는 그림을 실제 앱으로 만든다. 샘플 노트가 든 Vault 를 연다. npm run readme-images
 * 움직이는 그림은 Chromium 화면 송출(screencast) 프레임을 ffmpeg 로 GIF 로 묶는다(ffmpeg 가 PATH 에 있어야 한다).
 * Playwright 의 recordVideo 는 Electron 창을 띄우지 못한다
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUTPUT = join(ROOT, "docs", "images");
/** 편집기 툴바가 한 줄에 들어가는 크기 */
const WINDOW = { width: 1366, height: 820 } as const;

async function launch(): Promise<{ app: ElectronApplication; page: Page; home: string }> {
  const home = await mkdtemp(join(tmpdir(), "devnote-readme-"));
  const vault = join(home, "DevNote");
  await cp(join(ROOT, "resources", "sample-vault"), vault, { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[1] !== undefined));
  const app = await electron.launch({
    cwd: ROOT,
    args: [".", ...TEST_APP_SWITCHES],
    env: { ...env, DEVNOTE_VAULT: vault, DEVNOTE_USER_DATA: join(home, "profile"), DEVNOTE_TRASH: join(home, "trash") },
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, size) => {
    for (const window of BrowserWindow.getAllWindows()) window.setSize(size.width, size.height);
  }, WINDOW);
  await page.locator(".tree-panel").waitFor();
  await page.locator(".tree-row").filter({ hasText: SAMPLE_FOLDER }).first().click();
  await page.locator(".tree-row").filter({ hasText: MAIN_TITLE }).click();
  await editorBody(page).waitFor();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(800);
  return { app, page, home };
}

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUTPUT, `${name}.png`) });
}

/**
 * 하는 동안의 화면을 GIF 로 남긴다. 화면 송출은 바뀐 화면만 보내므로 프레임마다 다음 프레임까지의 시간을 적어 ffmpeg 에 넘긴다.
 * 팔레트를 먼저 뽑아 글자가 뭉개지지 않게 한다
 */
async function record(name: string, act: (page: Page) => Promise<void>): Promise<void> {
  const frames = await mkdtemp(join(tmpdir(), "devnote-frames-"));
  const { app, page, home } = await launch();
  const shots: { file: string; at: number }[] = [];
  try {
    const session = await page.context().newCDPSession(page);
    session.on("Page.screencastFrame", (frame: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
      const file = join(frames, `${String(shots.length).padStart(5, "0")}.png`);
      shots.push({ file, at: frame.metadata.timestamp ?? Date.now() / 1000 });
      void writeFile(file, Buffer.from(frame.data, "base64"));
      void session.send("Page.screencastFrameAck", { sessionId: frame.sessionId });
    });
    await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(800);
    await act(page);
    await page.waitForTimeout(1500);
    await session.send("Page.stopScreencast");
    await page.waitForTimeout(300);
  } finally {
    await closeApp(app);
    await rm(home, { recursive: true, force: true });
  }
  if (shots.length < 2) throw new Error("송출된 프레임이 없다");
  const list = shots.map((shot, index) => `file '${shot.file.replaceAll("\\", "/")}'\nduration ${Math.max(0.02, (shots[index + 1]?.at ?? shot.at + 1.5) - shot.at).toFixed(3)}`);
  const concat = join(frames, "frames.txt");
  // 마지막 프레임은 한 번 더 적어야 그 길이가 지켜진다(ffmpeg concat)
  await writeFile(concat, `${list.join("\n")}\nfile '${(shots[shots.length - 1]?.file ?? "").replaceAll("\\", "/")}'\n`);
  const filter = "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=5";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", concat, "-vf", filter, "-loop", "0", join(OUTPUT, `${name}.gif`)]);
  await rm(frames, { recursive: true, force: true });
}

test.beforeAll(async () => {
  await mkdir(OUTPUT, { recursive: true });
});

test("화면 캡처", async () => {
  const { app, page, home } = await launch();
  try {
    await shot(page, "overview");

    // 모든 노트에서 찾기
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.keyboard.insertText("링크");
    await page.waitForTimeout(1200);
    await shot(page, "search");
    // 트리로 돌아와 둘러보기 노트를 다시 연다
    await page.evaluate("location.reload()");
    await page.locator(".tree-row").filter({ hasText: MAIN_TITLE }).click();
    await editorBody(page).waitFor();
    await page.waitForTimeout(400);

    // 이미지 편집기
    await editorBody(page).locator("figure img").first().scrollIntoViewIfNeeded();
    await openImageEditor(page);
    await shot(page, "image-editor");
    await leave(page);

    // 다이어그램 편집 화면
    const diagram = editorBody(page).locator("figure[data-diagram]").first();
    await diagram.scrollIntoViewIfNeeded();
    await diagram.locator("svg").dblclick();
    await page.getByRole("dialog").first().waitFor();
    await page.waitForTimeout(800);
    await shot(page, "diagram");
    await page.keyboard.press("Escape");
  } finally {
    await closeApp(app);
    await rm(home, { recursive: true, force: true });
  }
});

test("움직이는 그림: / 메뉴로 블록 넣기", async () => {
  await record("slash-menu", async (page) => {
    const body = editorBody(page);
    await body.locator("h2").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    for (const key of "/표") {
      await page.keyboard.type(key, { delay: 120 });
    }
    await expect(page.getByRole("listbox").first()).toBeVisible();
    await page.waitForTimeout(700);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    for (const [index, cell] of ["포트", "속도", "용도", "COM3", "115200", "디버그 콘솔"].entries()) {
      if (index > 0) await page.keyboard.press("Tab");
      await page.keyboard.type(cell, { delay: 110 });
    }
  });
});

test("움직이는 그림: 이미지에 화살표와 글 그리기", async () => {
  await record("image-editor", async (page) => {
    await editorBody(page).locator("figure img").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await openImageEditor(page);
    const size = await editorBody(page).locator("figure img").first().evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight] as [number, number]);
    const box = await imageBox(page, size);
    await page.waitForTimeout(500);
    await chooseTool(page, "a");
    await drag(page, box, [0.55, 0.62], [0.42, 0.34]);
    await page.waitForTimeout(400);
    await chooseTool(page, "t");
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.66);
    await expect(page.locator(".excalidraw-wysiwyg")).toBeFocused();
    await page.keyboard.type("여기를 고친다", { delay: 120 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    await leave(page);
  });
});
