import { watch, type FSWatcher } from "chokidar";
import { relative, sep } from "node:path";
import type { VaultLayout } from "./layout.js";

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
}

export interface VaultWatcher {
  /**
   * 초기 스캔이 끝나면 풀린다.
   * 이 전에 생긴 변경은 감지되지 않으므로, 감시가 필요한 쪽은 기다려야 한다.
   */
  readonly ready: Promise<void>;
  /** 앱이 곧 쓸 파일을 알린다. 그 쓰기로 생긴 이벤트는 무시된다. */
  suppress(absolutePath: string): void;
  close(): Promise<void>;
}

const DEFAULT_BATCH_DELAY_MS = 150;
const DEFAULT_SUPPRESS_WINDOW_MS = 1200;

/** 감시하지 않는 폴더. 전부 파생물이거나 앱이 직접 만드는 것이다. */
function isIgnored(absolutePath: string, layout: VaultLayout): boolean {
  const relativePath = relative(layout.root, absolutePath);
  if (relativePath.startsWith("..")) return true;

  const head = relativePath.split(sep)[0] ?? "";
  return ".git" === head || ".index" === head || "node_modules" === head;
}

/**
 * Vault 를 감시해 외부 변경을 알린다.
 * AI 가 MCP 로 쓴 내용이나 사용자가 탐색기에서 옮긴 파일이 여기로 들어온다.
 */
export function watchVault(
  layout: VaultLayout,
  onChange: (changes: readonly VaultChange[]) => void,
  options: VaultWatcherOptions = {},
): VaultWatcher {
  const batchDelayMs = options.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS;
  const suppressWindowMs = options.suppressWindowMs ?? DEFAULT_SUPPRESS_WINDOW_MS;

  const suppressedUntil = new Map<string, number>();
  const pending = new Map<string, VaultChangeKind>();
  let timer: NodeJS.Timeout | null = null;

  const flush = (): void => {
    timer = null;
    if (0 === pending.size) return;

    const changes = [...pending].map(([path, kind]) => ({ kind, path }));
    pending.clear();
    onChange(changes);
  };

  const record = (kind: VaultChangeKind, absolutePath: string): void => {
    if (isIgnored(absolutePath, layout)) return;

    const until = suppressedUntil.get(absolutePath);
    if (undefined !== until) {
      if (Date.now() < until) return;
      suppressedUntil.delete(absolutePath);
    }

    pending.set(toVaultPath(layout, absolutePath), kind);
    if (null === timer) timer = setTimeout(flush, batchDelayMs);
  };

  const watcher: FSWatcher = watch(layout.root, {
    ignoreInitial: true,
    ignored: (absolutePath) => isIgnored(absolutePath, layout),
    awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 30 },
  });

  const ready = new Promise<void>((resolve) => {
    watcher.once("ready", () => resolve());
  });

  watcher.on("add", (absolutePath) => record("added", absolutePath));
  watcher.on("change", (absolutePath) => record("changed", absolutePath));
  watcher.on("unlink", (absolutePath) => record("removed", absolutePath));
  watcher.on("addDir", (absolutePath) => record("added", absolutePath));
  watcher.on("unlinkDir", (absolutePath) => record("removed", absolutePath));

  return {
    ready,
    suppress(absolutePath: string): void {
      suppressedUntil.set(absolutePath, Date.now() + suppressWindowMs);
    },
    async close(): Promise<void> {
      if (null !== timer) {
        clearTimeout(timer);
        timer = null;
      }
      pending.clear();
      await watcher.close();
    },
  };
}

function toVaultPath(layout: VaultLayout, absolutePath: string): string {
  return relative(layout.root, absolutePath).split(sep).join("/");
}
