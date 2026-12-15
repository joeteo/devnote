import { existsSync, readFileSync, statSync, watch, type FSWatcher } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { TEMPORARY_SUFFIX } from "./atomic-write.js";
import type { VaultLayout } from "./layout.js";
import { isEmptyFile, WRITE_SETTLE_MS } from "./partial-write.js";

export type VaultChangeKind = "added" | "changed" | "removed";

export interface VaultChange {
  readonly kind: VaultChangeKind;
  /** Vault 루트 기준 상대 경로. 구분자는 `/`. */
  readonly path: string;
}

export interface VaultWatcherOptions {
  /** 변경을 모아서 한 번에 알리는 간격. */
  readonly batchDelayMs?: number;
  /** 앱이 스스로 쓴 파일을 무시하는 시간. */
  readonly suppressWindowMs?: number;
  /** 비어 있는 파일(다른 프로그램이 쓰는 중)을 알리지 않고 기다리는 최대 시간. */
  readonly writeSettleMs?: number;
  /** 밖에서 그림의 합성 결과(assets/<이미지 ID>/composite.png)를 바꿨을 때. 열린 노트가 그림을 다시 읽는다 */
  readonly onImageChange?: (imageIds: readonly string[]) => void;
}

export interface VaultWatcher {
  /** 감시가 시작되면 풀린다. 이 전에 생긴 변경은 감지되지 않는다. */
  readonly ready: Promise<void>;
  /** 앱이 곧 쓸 파일·폴더를 알린다. 잠깐 동안 그 경로의 이벤트를 무시한다. 옮기기·지우기에 쓴다. */
  suppress(absolutePath: string): void;
  /**
   * 앱이 파일에 쓴 내용을 알린다. 그 파일의 이벤트는 지금 내용이 이것과 같을 때만 무시한다.
   * 시간으로 가리지 않으므로 저장 직후 들어온 진짜 외부 변경도 놓치지 않는다.
   */
  rememberWrite(absolutePath: string, content: string): void;
  /**
   * 앱이 지울 파일을 알린다. 그 파일의 삭제 이벤트는 파일이 지금 없을 때만 무시한다.
   * rememberWrite 처럼 시간으로 가리지 않아 디스크가 느려 이벤트가 늦게 와도 새지 않는다.
   */
  rememberRemoval(absolutePath: string): void;
  /** 앱이 쓴 그림 합성 결과를 알린다. 지금 내용이 이것과 같으면 밖에서 바뀐 그림으로 알리지 않는다 */
  rememberImageWrite(absolutePath: string, content: Uint8Array): void;
  close(): Promise<void>;
}

const DEFAULT_BATCH_DELAY_MS = 150;
/**
 * 앱이 스스로 쓴 파일의 이벤트를 무시하는 시간. fs.watch 는 쓰기 직후 바로 알리므로 짧게 둔다.
 * 길면 그 사이 들어온 진짜 외부 변경까지 묻힌다. 열린 노트는 편집기가 내용으로 한 번 더 가린다.
 */
const DEFAULT_SUPPRESS_WINDOW_MS = 300;

/** 감시하지 않는 폴더와 쓰는 중인 임시 파일. 폴더는 전부 파생물이거나 앱이 직접 만드는 것이다. 이미지는 노트가 가리킬 때만 의미가 있어 노트 변경으로 충분하다. */
function isIgnored(absolutePath: string, layout: VaultLayout): boolean {
  const relativePath = relative(layout.root, absolutePath);
  if (relativePath.startsWith("..") || relativePath.endsWith(TEMPORARY_SUFFIX)) return true;

  const head = relativePath.split(sep)[0] ?? "";
  return head === ".git" || head === ".devnote" || head === "assets" || head === "node_modules";
}

/** 이벤트가 가리키는 경로의 지금 상태로 종류를 정한다. 폴더 안 내용 변화는 그 안의 파일 이벤트로 온다. */
function kindOf(eventType: string, absolutePath: string): VaultChangeKind | null {
  if (!existsSync(absolutePath)) return "removed";
  if (eventType === "rename") return "added";
  try {
    return statSync(absolutePath).isDirectory() ? null : "changed";
  } catch {
    return null;
  }
}

/** 그림 합성 결과 파일이면 그 이미지 ID. 그 밖의 assets 파일은 노트가 가리킬 때만 의미가 있어 보지 않는다 */
function compositeImageOf(absolutePath: string, layout: VaultLayout): string | null {
  const parts = relative(layout.root, absolutePath).split(sep);
  return parts.length === 3 && parts[0] === "assets" && parts[2] === "composite.png" && /^img_[0-9a-f]{12}$/.test(parts[1] ?? "") ? (parts[1] as string) : null;
}

/**
 * Vault 를 감시해 외부 변경을 알린다.
 * AI 가 MCP 로 쓴 내용이나 사용자가 탐색기에서 옮긴 파일이 여기로 들어온다.
 *
 * 루트 하나만 재귀로 감시한다. 하위 폴더마다 핸들을 열면 Windows 에서 그 폴더를
 * 옮기거나 지울 수 없게 된다(앱의 카테고리 이동도, 탐색기의 이동도 EPERM).
 */
export function watchVault(
  layout: VaultLayout,
  onChange: (changes: readonly VaultChange[]) => void,
  options: VaultWatcherOptions = {},
): VaultWatcher {
  const batchDelayMs = options.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS;
  const suppressWindowMs = options.suppressWindowMs ?? DEFAULT_SUPPRESS_WINDOW_MS;
  const writeSettleMs = options.writeSettleMs ?? WRITE_SETTLE_MS;

  const suppressedUntil = new Map<string, number>();
  const pending = new Map<string, VaultChangeKind>();
  /** Vault 상대 경로 → 앱이 마지막으로 쓴 내용. */
  const written = new Map<string, string>();
  /** 앱이 지운 파일(Vault 상대 경로). 다시 쓰면 빠진다. */
  const removed = new Set<string>();

  /** 이 변경이 앱 자신이 한 것인가. 쓴 파일은 지금 내용이 앱이 쓴 그대로, 지운 파일은 지금도 없으면 그렇다. */
  const isOwnChange = (path: string, kind: VaultChangeKind): boolean => {
    if (kind === "removed") return removed.has(path) && !existsSync(join(layout.root, path));
    const content = written.get(path);
    if (content === undefined) return false;
    try {
      return readFileSync(join(layout.root, path), "utf8") === content;
    } catch {
      return false;
    }
  };
  /** 합성 결과 파일(절대 경로) → 앱이 마지막으로 쓴 내용의 해시 */
  const writtenImages = new Map<string, string>();
  const isOwnImage = (absolutePath: string): boolean => {
    const digest = writtenImages.get(absolutePath);
    if (digest === undefined) return false;
    try {
      return digestOf(readFileSync(absolutePath)) === digest;
    } catch {
      return false;
    }
  };
  /** 비어 있어 알리지 않고 기다리는 파일(Vault 상대 경로) → 기다리기 시작한 시각 */
  const emptySince = new Map<string, number>();
  /** 다른 프로그램이 아직 쓰고 있는 파일인가. 알리면 트리가 그 노트를 빼고 열린 편집기가 닫힌다. 오래 비어 있으면 그대로 알린다 */
  const isBeingWritten = (path: string, kind: VaultChangeKind): boolean => {
    if (kind === "removed" || !isEmptyFile(join(layout.root, path))) {
      emptySince.delete(path);
      return false;
    }
    const since = emptySince.get(path) ?? Date.now();
    emptySince.set(path, since);
    if (Date.now() - since < writeSettleMs) return true;
    emptySince.delete(path);
    return false;
  };
  let timer: NodeJS.Timeout | null = null;
  /** 이미지 ID → 바뀐 합성 결과 파일 */
  const changedImages = new Map<string, string>();

  const flush = (): void => {
    timer = null;
    const imageIds = [...changedImages].filter(([, path]) => !isOwnImage(path)).map(([imageId]) => imageId);
    changedImages.clear();
    if (imageIds.length > 0) options.onImageChange?.(imageIds);
    if (pending.size === 0) return;

    const ready = [...pending].filter(([path, kind]) => !isBeingWritten(path, kind));
    for (const [path] of ready) pending.delete(path);
    if (pending.size > 0) timer = setTimeout(flush, batchDelayMs);

    const changes = ready.filter(([path, kind]) => !isOwnChange(path, kind)).map(([path, kind]) => ({ kind, path }));
    if (changes.length > 0) onChange(changes);
  };

  const record = (kind: VaultChangeKind, absolutePath: string): void => {
    if (isIgnored(absolutePath, layout)) return;

    const until = suppressedUntil.get(absolutePath);
    if (until !== undefined) {
      if (Date.now() < until) return;
      suppressedUntil.delete(absolutePath);
    }

    pending.set(toVaultPath(layout, absolutePath), kind);
    if (timer === null) timer = setTimeout(flush, batchDelayMs);
  };

  const watcher: FSWatcher = watch(layout.root, { recursive: true }, (eventType, fileName) => {
    if (fileName === null) return;
    const absolutePath = join(layout.root, fileName);
    const imageId = compositeImageOf(absolutePath, layout);
    if (imageId !== null) {
      changedImages.set(imageId, absolutePath);
      if (timer === null) timer = setTimeout(flush, batchDelayMs);
      return;
    }
    if (isIgnored(absolutePath, layout)) return;
    const kind = kindOf(eventType, absolutePath);
    if (kind !== null) record(kind, absolutePath);
  });
  // 감시가 끊겨도 앱은 계속 쓴다. 외부 변경 알림만 멈춘다.
  watcher.on("error", (cause) => console.error("Vault watcher error", cause));

  // fs.watch 는 만들 때 바로 감시를 시작한다.
  const ready = Promise.resolve();

  return {
    ready,
    suppress(absolutePath: string): void {
      suppressedUntil.set(absolutePath, Date.now() + suppressWindowMs);
    },
    rememberWrite(absolutePath: string, content: string): void {
      const path = toVaultPath(layout, absolutePath);
      written.set(path, content);
      removed.delete(path);
    },
    rememberRemoval(absolutePath: string): void {
      const path = toVaultPath(layout, absolutePath);
      removed.add(path);
      written.delete(path);
    },
    rememberImageWrite(absolutePath: string, content: Uint8Array): void {
      writtenImages.set(absolutePath, digestOf(content));
    },
    async close(): Promise<void> {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      pending.clear();
      emptySince.clear();
      changedImages.clear();
      watcher.close();
    },
  };
}

function digestOf(content: Uint8Array): string {
  return createHash("sha1").update(content).digest("hex");
}

function toVaultPath(layout: VaultLayout, absolutePath: string): string {
  return relative(layout.root, absolutePath).split(sep).join("/");
}
