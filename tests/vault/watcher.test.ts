import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layoutOf, type VaultLayout } from "@main/vault/layout.js";
import { watchVault, type VaultChange, type VaultWatcher } from "@main/vault/watcher.js";

// 감시 시작(untilWatching)과 알림 기다리기(until)가 느린 OS 에서 기본 5초를 넘을 수 있다
vi.setConfig({ testTimeout: 30_000 });

let layout: VaultLayout;
let watcher: VaultWatcher;
let seen: VaultChange[];

beforeEach(async () => {
  layout = layoutOf(await mkdtemp(join(tmpdir(), "devnote-watcher-")));
  await mkdir(layout.notes, { recursive: true });
  seen = [];
  // 시간 창을 0 으로 둔다. 디스크가 느려 이벤트가 시간 창보다 늦게 오는 경우와 같다
  watcher = watchVault(layout, (changes) => seen.push(...changes), { batchDelayMs: 50, suppressWindowMs: 0 });
});

afterEach(async () => {
  await watcher.close();
  await rm(layout.root, { recursive: true, force: true });
});

/** 감시가 돌기 시작할 때까지 기다린다. macOS(FSEvents)는 켠 직후의 변경을 놓칠 수 있어 알림이 올 때까지 표지 파일을 다시 쓴다 */
async function untilWatching(): Promise<void> {
  const marker = join(layout.notes, "표지.txt");
  for (let attempt = 0; attempt < 20 && !seen.some((change) => change.path.endsWith("표지.txt")); attempt += 1) {
    await writeFile(marker, String(attempt), "utf8");
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  expect(seen.some((change) => change.path.endsWith("표지.txt"))).toBe(true);
  seen = [];
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 600));

/** 알림이 올 때까지 기다린다. 알림 지연은 OS 마다 달라(macOS FSEvents) 고정 시간으로 기다리지 않는다 */
async function until(condition: () => boolean): Promise<void> {
  for (let waited = 0; waited < 10_000 && !condition(); waited += 50) await new Promise((resolve) => setTimeout(resolve, 50));
}

describe("워처: 앱 자신의 변경", () => {
  it("앱이 쓴 내용 그대로인 파일은 이벤트가 늦게 와도 알리지 않는다", async () => {
    await untilWatching();
    const file = join(layout.notes, "앱.html");
    watcher.rememberWrite(file, "앱이 쓴 글");
    await writeFile(file, "앱이 쓴 글", "utf8");
    await settle();
    expect(seen.filter((change) => change.path.endsWith("앱.html"))).toEqual([]);
  });

  it("앱이 지운 파일은 이벤트가 늦게 와도 알리지 않는다. 다시 생기면 알린다", async () => {
    const file = join(layout.notes, "옛 이름.html");
    await writeFile(file, "글", "utf8");
    await untilWatching();

    watcher.rememberRemoval(file);
    await rm(file);
    await settle();
    expect(seen.filter((change) => change.path.endsWith("옛 이름.html"))).toEqual([]);

    // 앱이 지운 뒤 바깥에서 같은 이름으로 만들면 바깥 변경이다
    await writeFile(file, "바깥 글", "utf8");
    await until(() => seen.some((change) => change.path.endsWith("옛 이름.html") && change.kind !== "removed"));
    expect(seen.some((change) => change.path.endsWith("옛 이름.html") && change.kind !== "removed")).toBe(true);
  });

  it("앱이 지운 것으로 알린 파일도 아직 있으면(지우기 실패) 바깥 변경은 알린다", async () => {
    const file = join(layout.notes, "남은.html");
    await writeFile(file, "글", "utf8");
    await untilWatching();
    watcher.rememberRemoval(file);
    await writeFile(file, "바깥에서 고친 글", "utf8");
    await until(() => seen.some((change) => change.path.endsWith("남은.html")));
    expect(seen.some((change) => change.path.endsWith("남은.html"))).toBe(true);
  });
});

describe("워처: 바깥 프로그램의 쓰기", () => {
  it("파일을 비우고 다시 쓰면 다 쓴 뒤에 알린다. 빈 동안에는 알리지 않는다", async () => {
    const file = join(layout.notes, "바깥.html");
    await writeFile(file, "처음 글", "utf8");
    await untilWatching();

    await writeFile(file, "", "utf8");
    await settle();
    expect(seen.filter((change) => change.path.endsWith("바깥.html"))).toEqual([]);

    await writeFile(file, "다시 쓴 글", "utf8");
    await until(() => seen.some((change) => change.path.endsWith("바깥.html")));
    expect(seen.filter((change) => change.path.endsWith("바깥.html")).length).toBeGreaterThan(0);
  });

  it("기다려도 비어 있는 파일은 그대로 알린다", async () => {
    await watcher.close();
    watcher = watchVault(layout, (changes) => seen.push(...changes), { batchDelayMs: 50, writeSettleMs: 300 });
    const file = join(layout.notes, "빈.html");
    await writeFile(file, "글", "utf8");
    await untilWatching();

    await writeFile(file, "", "utf8");
    // macOS 는 내용을 고친 파일도 새로 생긴 것으로 알릴 수 있어 종류는 따지지 않는다
    await until(() => seen.some((change) => change.path.endsWith("빈.html") && change.kind !== "removed"));
    expect(seen.some((change) => change.path.endsWith("빈.html") && change.kind !== "removed")).toBe(true);
  });
});

describe("워처: 그림", () => {
  it("밖에서 바꾼 합성 결과(composite.png)는 그림 ID 로 따로 알리고, 앱이 쓴 내용 그대로인 것과 다른 assets 파일은 알리지 않는다", async () => {
    await watcher.close();
    const images: string[] = [];
    watcher = watchVault(layout, (changes) => seen.push(...changes), { batchDelayMs: 50, onImageChange: (ids) => images.push(...ids) });
    const folder = join(layout.root, "assets", "img_00000000000a");
    const own = join(layout.root, "assets", "img_00000000000b");
    await mkdir(folder, { recursive: true });
    await mkdir(own, { recursive: true });
    await untilWatching();

    await writeFile(join(folder, "scene.json"), "{}", "utf8");
    await writeFile(join(folder, "composite.png"), "png", "utf8");
    watcher.rememberImageWrite(join(own, "composite.png"), Buffer.from("png"));
    await writeFile(join(own, "composite.png"), "png", "utf8");
    await settle();
    expect([...new Set(images)]).toEqual(["img_00000000000a"]);
    expect(seen.filter((change) => change.path.startsWith("assets/"))).toEqual([]);

    // 앱이 쓴 뒤 밖에서 다시 바꾸면 알린다
    images.length = 0;
    await writeFile(join(own, "composite.png"), "png2", "utf8");
    await settle();
    expect([...new Set(images)]).toEqual(["img_00000000000b"]);
  });
});
