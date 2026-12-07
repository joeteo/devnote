import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import type { Locale } from "../../src/shared/i18n/index.js";
import { TEST_APP_SWITCHES, closeApp, editorBody, prepareProfile } from "../../tests/e2e/app.js";
import { SAMPLE_CONTENT } from "../sample-vault/content/index.js";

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
  /** 앱 화면과 장면이 치는 글의 언어 */
  readonly language: Locale;
}

/** 앱을 띄우기 전에 home(이 실행의 임시 폴더)을 꾸리고 앱에 더 넘길 환경 변수를 돌려준다 */
export type Environment = (home: string) => Promise<Readonly<Record<string, string>>>;

/** 녹화할 장면. prepare 는 녹화 전에 화면을 꾸린다(새 노트 열기 등) */
export interface Scene {
  readonly act: (session: Session) => Promise<void>;
  readonly prepare?: (session: Session) => Promise<void>;
  readonly environment?: Environment;
}

/** 그 언어의 화면으로 샘플 노트를 연 앱을 띄운다 */
export async function launch(language: Locale, environment?: Environment): Promise<Session & { home: string }> {
  const home = await mkdtemp(join(tmpdir(), "devnote-capture-"));
  const vault = join(home, "DevNote");
  const sample = SAMPLE_CONTENT[language];
  await cp(join(ROOT, "resources", "sample-vault", language), vault, { recursive: true });
  await prepareProfile(join(home, "profile"), language);
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[1] !== undefined));
  const extra = (await environment?.(home)) ?? {};
  const app = await electron.launch({
    cwd: ROOT,
    args: [".", ...TEST_APP_SWITCHES],
    env: { ...env, ...extra, DEVNOTE_VAULT: vault, DEVNOTE_USER_DATA: join(home, "profile"), DEVNOTE_TRASH: join(home, "trash"), DEVNOTE_EXPORT_DIR: join(home, "exports") },
  });
  const page = await app.firstWindow();
  await resizeWindow(app, WINDOW);
  await page.locator(".tree-panel").waitFor();
  await page.locator(".tree-row").filter({ hasText: sample.folder }).first().click();
  await page.locator(".tree-row").filter({ hasText: sample.mainTitle }).click();
  await editorBody(page).waitFor();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(800);
  return { app, page, home, vault, language };
}

/** 화면(창 안쪽) 크기를 바꾼다. 캡처가 이 크기로 나온다 */
export async function resizeWindow(app: ElectronApplication, size: { readonly width: number; readonly height: number }): Promise<void> {
  await app.evaluate(({ BrowserWindow }, { width, height }) => {
    for (const window of BrowserWindow.getAllWindows()) window.setContentSize(width, height);
  }, size);
}

export async function shot(page: Page, path: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path });
}

/** 평소 캡처 너비에 size 의 비율로 찍어 size 로 줄인다. 툴바가 그대로 한 줄에 들어간다 */
export async function scaledShot(session: { readonly app: ElectronApplication; readonly page: Page }, path: string, size: { readonly width: number; readonly height: number }): Promise<void> {
  await resizeWindow(session.app, { width: WINDOW.width, height: Math.round((WINDOW.width * size.height) / size.width) });
  const full = `${path}.full.png`;
  await shot(session.page, full);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", full, "-vf", `scale=${size.width}:${size.height}:flags=lanczos`, path]);
  await rm(full);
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
 * 그 언어로 장면을 하는 동안의 화면을 남긴다.
 * 화면 송출은 바뀐 화면만 보내므로 프레임마다 다음 프레임까지의 시간을 적어 ffmpeg 에 넘긴다
 */
export async function record(outputs: Outputs, language: Locale, scene: Scene): Promise<void> {
  const frames = await mkdtemp(join(tmpdir(), "devnote-frames-"));
  const { home, ...session } = await launch(language, scene.environment);
  const { app, page } = session;
  const shots: { file: string; at: number }[] = [];
  try {
    await scene.prepare?.(session);
    const screencast = await page.context().newCDPSession(page);
    screencast.on("Page.screencastFrame", (frame: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
      const file = join(frames, `${String(shots.length).padStart(5, "0")}.png`);
      shots.push({ file, at: frame.metadata.timestamp ?? Date.now() / 1000 });
      void writeFile(file, Buffer.from(frame.data, "base64"));
      void screencast.send("Page.screencastFrameAck", { sessionId: frame.sessionId });
    });
    await screencast.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(800);
    await scene.act(session);
    await page.waitForTimeout(1500);
    await screencast.send("Page.stopScreencast");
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
