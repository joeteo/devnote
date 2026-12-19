import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import type { Locale } from "../../src/shared/i18n/index.js";
import { TEST_APP_SWITCHES, closeApp, editorBody, prepareProfile } from "../../tests/e2e/app.js";
import { SAMPLE_CONTENT } from "../sample-vault/content/index.js";
import { Camera } from "./camera.js";
import { Pointer, showPointer } from "./pointer.js";
import { Timeline } from "./timeline.js";

/**
 * 문서·사이트용 화면을 실제 앱으로 찍는다. 샘플 노트가 든 Vault 를 연다.
 * 움직이는 화면은 Chromium 화면 송출(screencast) 프레임을 ffmpeg 로 GIF·MP4 로 묶는다(ffmpeg 가 PATH 에 있어야 한다).
 * Playwright 의 recordVideo 는 Electron 창을 띄우지 못한다.
 * 화면은 2배 배율로 찍는다. 고해상도 화면에서도 글자가 선명하고, 카메라로 키워도 흐려지지 않는다
 */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** 편집기 툴바가 한 줄에 들어가는 크기 */
const WINDOW = { width: 1366, height: 820 } as const;
/** 찍는 배율. 창 크기(CSS px)는 그대로 두고 화소만 늘린다 */
const SCALE = 2;
const CAPTURE_SWITCHES = TEST_APP_SWITCHES.map((value) => (value.startsWith("--force-device-scale-factor=") ? `--force-device-scale-factor=${SCALE}` : value));

export interface Session {
  readonly app: ElectronApplication;
  readonly page: Page;
  readonly vault: string;
  /** 앱 화면과 장면이 치는 글의 언어 */
  readonly language: Locale;
  /** 녹화 화면의 확대·이동. 녹화가 끝난 뒤 입힌다 */
  readonly camera: Camera;
  /** 앱 휴지통 대신 쓰는 이 실행의 폴더 */
  readonly trash: string;
  /** 내보내기가 저장 창 없이 파일을 쓰는 폴더 */
  readonly exports: string;
  /** 누를 곳으로 미끄러져 가서 누르는 마우스 */
  readonly pointer: Pointer;
  /** 기다리기만 하는 구간을 빨리 돌린다 */
  readonly timeline: Timeline;
}

/** 녹화 시계(초). 화면 송출 프레임의 시각과 같은 기준이다 */
const clock = () => Date.now() / 1000;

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
  const trash = join(home, "trash");
  const exports = join(home, "exports");
  const app = await electron.launch({
    cwd: ROOT,
    args: [".", ...CAPTURE_SWITCHES],
    env: { ...env, ...extra, DEVNOTE_VAULT: vault, DEVNOTE_USER_DATA: join(home, "profile"), DEVNOTE_TRASH: trash, DEVNOTE_EXPORT_DIR: exports },
  });
  const page = await app.firstWindow();
  await resizeWindow(app, WINDOW);
  await page.locator(".tree-panel").waitFor();
  await page.locator(".tree-row").filter({ hasText: sample.folder }).first().click();
  await page.locator(".tree-row").filter({ hasText: sample.mainTitle }).click();
  await editorBody(page).waitFor();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(800);
  // 화면 크기에 따라 창이 1px 줄어들 수 있어 실제 안쪽 크기로 카메라를 맞춘다
  const inner = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  return { app, page, home, vault, language, trash, exports, camera: new Camera(inner, clock), pointer: new Pointer(page), timeline: new Timeline(clock) };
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

/**
 * 사이트 영상 너비. 2배로 찍은 화면(약 2730px)을 줄인다. 사이트는 영상을 최대 약 1150px 로 보여 주므로
 * 고해상도 화면에서도 선명하고 용량은 절반 아래다
 */
const MP4_WIDTH = 1920;
/** README GIF 너비. GitHub 본문 폭(약 880px)보다 조금 넓게 둔다. 카메라가 움직이면 화면 전체가 바뀌어 GIF 가 커지므로 더 키우지 않는다 */
const GIF_WIDTH = 1000;

/** 장면 GIF 의 초당 장면 수 */
const GIF_FPS = 10;

/** GIF 는 바뀐 곳 위주로 팔레트를 뽑아 글자가 뭉개지지 않게 한다. 디더링은 글자에 점무늬를 남기고 용량을 키워 끈다 */
const gifFilter = (fps: number) => `fps=${fps},scale=${GIF_WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
const MP4_FILTER = `scale=${MP4_WIDTH}:-2:flags=lanczos,format=yuv420p`;
const MP4_ARGS = ["-c:v", "libx264", "-crf", "22", "-preset", "slow", "-movflags", "+faststart"];

/**
 * 그 언어로 장면을 하는 동안의 화면을 남긴다.
 * 화면 송출은 바뀐 화면만 보내므로 프레임마다 다음 프레임까지의 시간을 적어 ffmpeg 에 넘긴다.
 * 장면이 카메라를 움직였으면 30fps 로 고르게 한 뒤 확대·이동을 입힌다
 */
export async function record(outputs: Outputs, language: Locale, scene: Scene): Promise<void> {
  const frames = await mkdtemp(join(tmpdir(), "devnote-frames-"));
  const { home, ...session } = await launch(language, scene.environment);
  const { app, page, camera, timeline } = session;
  const shots: { file: string; at: number }[] = [];
  const writes: Promise<void>[] = [];
  try {
    await scene.prepare?.(session);
    await showPointer(page);
    const screencast = await page.context().newCDPSession(page);
    screencast.on("Page.screencastFrame", (frame: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
      const file = join(frames, `${String(shots.length).padStart(5, "0")}.png`);
      shots.push({ file, at: frame.metadata.timestamp ?? Date.now() / 1000 });
      writes.push(writeFile(file, Buffer.from(frame.data, "base64")));
      // 앱을 닫은 뒤 늦게 온 프레임은 답할 곳이 없다
      screencast.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => undefined);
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
  // 프레임 파일을 다 쓰기 전에 묶으면 끝부분이 빠진다
  await Promise.all(writes);
  const start = shots[0]?.at ?? 0;
  const videoTime = (at: number) => timeline.videoTime(start, at);
  // 빨리 돌린 구간의 프레임은 아주 짧아진다. fps 필터가 그 사이를 고르게 솎는다
  const list = shots.map((shot, index) => `file '${shot.file.replaceAll("\\", "/")}'\nduration ${Math.max(0.001, videoTime(shots[index + 1]?.at ?? shot.at + 1.5) - videoTime(shot.at)).toFixed(3)}`);
  const concat = join(frames, "frames.txt");
  // 마지막 프레임은 한 번 더 적어야 그 길이가 지켜진다(ffmpeg concat)
  await writeFile(concat, `${list.join("\n")}\nfile '${(shots[shots.length - 1]?.file ?? "").replaceAll("\\", "/")}'\n`);
  const input = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", concat];
  const timing = ["fps=30", ...(camera.moved ? [camera.filter(videoTime, SCALE)] : [])].join(",");
  if (outputs.gif !== undefined) execFileSync("ffmpeg", [...input, "-vf", `${timing},${gifFilter(GIF_FPS)}`, "-loop", "0", outputs.gif]);
  if (outputs.mp4 !== undefined) execFileSync("ffmpeg", [...input, "-vf", `${timing},${MP4_FILTER}`, ...MP4_ARGS, outputs.mp4]);
  await rm(frames, { recursive: true, force: true });
}

/** 합칠 때 장면 사이를 겹쳐 넘기는 시간(초) */
const CROSSFADE = 0.5;

/** 합칠 영상 하나. 앞에서 from 초부터 to 초(없으면 끝에서 dropEnd 초 앞)까지 쓰고, speed 배로 빠르게 돌린다 */
export interface Clip {
  readonly file: string;
  readonly from?: number;
  readonly to?: number;
  readonly dropEnd?: number;
  readonly speed?: number;
}

function durationOf(file: string): number {
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).trim());
}

/** 다 만든 MP4 를 GIF 로 바꾼다 */
export function videoToGif(mp4: string, gif: string, fps: number): void {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", gifFilter(fps), "-loop", "0", gif]);
}

/** 따로 녹화한 MP4 들을 차례로 이어 하나로 만든다. 장면 사이는 겹쳐 넘긴다. 각 영상이 시작하는 초를 돌려준다 */
export function joinClips(clips: readonly Clip[], output: string): number[] {
  const parts = clips.map((clip) => {
    const from = clip.from ?? 0;
    const to = clip.to ?? durationOf(clip.file) - (clip.dropEnd ?? 0);
    const speed = clip.speed ?? 1;
    return { ...clip, from, to, speed, length: (to - from) / speed };
  });
  const filters = parts.map((part, index) => `[${index}:v]trim=start=${part.from}:end=${part.to},setpts=(PTS-STARTPTS)/${part.speed},fps=30,settb=1/30[c${index}]`);
  let previous = "[c0]";
  let elapsed = parts[0]?.length ?? 0;
  const starts = [0];
  for (let index = 1; index < parts.length; index += 1) {
    const label = `[v${index}]`;
    // 겹쳐 넘기는 가운데를 다음 영상의 시작으로 본다
    starts.push(Number((elapsed - CROSSFADE / 2).toFixed(2)));
    filters.push(`${previous}[c${index}]xfade=transition=fade:duration=${CROSSFADE}:offset=${(elapsed - CROSSFADE).toFixed(3)}${label}`);
    previous = label;
    elapsed += (parts[index]?.length ?? 0) - CROSSFADE;
  }
  const graph = `${filters.join(";")};${previous}format=yuv420p[out]`;
  const inputs = parts.flatMap((part) => ["-i", part.file]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", graph, "-map", "[out]", ...MP4_ARGS, output]);
  return starts;
}
