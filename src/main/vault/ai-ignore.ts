import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { writeAtomically } from "./atomic-write.js";
import { categoryDirectory, type VaultLayout } from "./layout.js";
import { SCENE_FILE } from "./asset-store.js";
import type { FileChangeHooks } from "./note-store.js";
import { toLongPath } from "./path-guard.js";
import type { TreeCategory } from "./tree.js";

/**
 * AI 에게 숨긴 것을 파일 검색(rg, Claude Code 의 Grep)도 건너뛰게 폴더마다 .ignore 를 둔다(설계서 8.5).
 * 앱이 쓴 줄은 두 표시 사이에만 있다. 그 밖의 줄은 사용자의 것이다.
 */

const IGNORE_FILE = ".ignore";
const SECTION_START = "# DevNote: hidden from AI";
const SECTION_END = "# DevNote: end";
const SECTION = new RegExp(`^${SECTION_START}\\r?\\n[\\s\\S]*?^${SECTION_END}(?:\\r?\\n|$)`, "gm");
const EVERYTHING = "*";

/** 폴더 안 파일 하나를 가리키는 줄. 무시 규칙에서 뜻이 있는 글자는 글자 그대로 읽히게 한다 */
function ignoreLineOf(fileName: string): string {
  return `/${fileName.replace(/[\\[\]{}*?!#]/g, "\\$&")}`;
}

/** 앱이 .ignore 를 둘 수 있는 폴더 전부와 거기 있어야 할 줄. 쓸 것이 없으면 빈 목록이다 */
function wantedLines(layout: VaultLayout, root: TreeCategory): ReadonlyMap<string, readonly string[]> {
  const wanted = new Map<string, readonly string[]>();
  let anyHidden = false;
  const walk = (category: TreeCategory): void => {
    const lines =
      category.aiHidden === true
        ? [EVERYTHING]
        : category.children.flatMap((child) => (child.kind === "note" && child.aiHidden === true ? [ignoreLineOf(child.fileName)] : [])).sort();
    if (lines.length > 0) anyHidden = true;
    wanted.set(categoryDirectory(layout, category.path), lines);
    for (const child of category.children) if (child.kind === "category") walk(child);
  };
  walk(root);
  // 휴지통·버전 기록·검색 색인과, 그림에 적은 글자
  wanted.set(join(layout.root, ".devnote"), anyHidden ? [EVERYTHING] : []);
  wanted.set(layout.assets, anyHidden ? [SCENE_FILE] : []);
  return wanted;
}

/** 앱의 구간만 바꾼 내용. 사용자가 쓴 줄은 그대로 둔다 */
function withSection(current: string, lines: readonly string[]): string {
  const own = current.replace(SECTION, "");
  if (lines.length === 0) return own;
  const gap = own === "" || own.endsWith("\n") ? "" : "\n";
  return `${own}${gap}${[SECTION_START, ...lines, SECTION_END].join("\n")}\n`;
}

async function syncFile(directory: string, lines: readonly string[], hooks: FileChangeHooks): Promise<void> {
  const path = join(directory, IGNORE_FILE);
  const current = await readFile(toLongPath(path), "utf8").catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return null;
    throw cause;
  });
  if (current === null && lines.length === 0) return;
  const next = withSection(current ?? "", lines);
  if (next === current) return;
  if (next === "") {
    hooks.beforeRemove?.(path);
    await rm(toLongPath(path), { force: true });
    return;
  }
  hooks.beforeWrite?.(path, next);
  await writeAtomically(path, next);
}

/** 트리에 맞게 .ignore 를 쓰고 지운다. 마지막으로 맞춘 것과 같으면 파일을 보지 않는다 */
export class AiIgnoreSync {
  private synced: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly layout: VaultLayout,
    private readonly hooks: FileChangeHooks,
  ) {}

  /** 실패해도 던지지 않는다. 다음에 트리를 읽을 때 다시 맞춘다 */
  sync(root: TreeCategory): Promise<void> {
    this.queue = this.queue.then(() => this.apply(wantedLines(this.layout, root)));
    return this.queue;
  }

  private async apply(wanted: ReadonlyMap<string, readonly string[]>): Promise<void> {
    const key = JSON.stringify([...wanted].filter(([, lines]) => lines.length > 0));
    if (key === this.synced) return;
    const results = await Promise.allSettled([...wanted].map(([directory, lines]) => syncFile(directory, lines, this.hooks)));
    this.synced = results.every((result) => result.status === "fulfilled") ? key : null;
  }
}
