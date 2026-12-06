import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { TEST_APP_SWITCHES, closeApp, editorBody } from "../../tests/e2e/app.js";
import { MAIN_TITLE, SAMPLE_FOLDER } from "../sample-vault/content.js";

/**
 * 문서·사이트용 화면을 실제 앱으로 찍는다. 샘플 노트가 든 Vault 를 연다.
 * 움직이는 화면은 Chromium 화면 송출(screencast) 프레임을 ffmpeg 로 GIF·MP4 로 묶는다(ffmpeg 가 PATH 에 있어야 한다).
 * Playwright 의 recordVideo 는 Electron 창을 띄우지 못한다
 */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** 편집기 툴바가 한 줄에 들어가는 크기 */
const WINDOW = { width: 1366, height: 820 } as const;

export interface Session {
  readonly app: ElectronApplication;
  readonly page: Page;
  readonly vault: string;
}

export async function launch(): Promise<Session & { home: string }> {
  const home = await mkdtemp(join(tmpdir(), "devnote-capture-"));
  const vault = join(home, "DevNote");
  await cp(join(ROOT, "resources", "sample-vault"), vault, { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[1] !== undefined));
  const app = await electron.launch({
    cwd: ROOT,
    args: [".", ...TEST_APP_SWITCHES],
    env: { ...env, DEVNOTE_VAULT: vault, DEVNOTE_USER_DATA: join(home, "profile"), DEVNOTE_TRASH: join(home, "trash"), DEVNOTE_EXPORT_DIR: join(home, "exports") },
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
  return { app, page, home, vault };
}

export async function shot(page: Page, path: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path });
}

/** 녹화 결과를 둘 곳. 형식마다 하나 */
export interface Outputs {
  readonly gif?: string;
  readonly mp4?: string;
}

/** GIF 는 팔레트를 먼저 뽑아 글자가 뭉개지지 않게 한다. MP4 는 원래 크기와 색 그대로다 */
const GIF_FILTER = "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=5";
const MP4_ARGS = ["-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-preset", "slow", "-movflags", "+faststart"];

/**
 * 하는 동안의 화면을 남긴다. 화면 송출은 바뀐 화면만 보내므로 프레임마다 다음 프레임까지의 시간을 적어 ffmpeg 에 넘긴다.
 * prepare 는 녹화 전에 화면을 꾸린다(새 노트 열기 등)
 */
export async function record(
  outputs: Outputs,
  act: (session: Session) => Promise<void>,
  prepare?: (session: Session) => Promise<void>,
): Promise<void> {
  const frames = await mkdtemp(join(tmpdir(), "devnote-frames-"));
  const { app, page, home, vault } = await launch();
  const shots: { file: string; at: number }[] = [];
  try {
    await prepare?.({ app, page, vault });
    const session = await page.context().newCDPSession(page);
    session.on("Page.screencastFrame", (frame: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
      const file = join(frames, `${String(shots.length).padStart(5, "0")}.png`);
      shots.push({ file, at: frame.metadata.timestamp ?? Date.now() / 1000 });
      void writeFile(file, Buffer.from(frame.data, "base64"));
      void session.send("Page.screencastFrameAck", { sessionId: frame.sessionId });
    });
    await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(800);
    await act({ app, page, vault });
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
  const input = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", concat];
  if (outputs.gif !== undefined) execFileSync("ffmpeg", [...input, "-vf", GIF_FILTER, "-loop", "0", outputs.gif]);
  if (outputs.mp4 !== undefined) execFileSync("ffmpeg", [...input, ...MP4_ARGS, outputs.mp4]);
  await rm(frames, { recursive: true, force: true });
}
