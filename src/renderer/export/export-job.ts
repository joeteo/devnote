import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "@shared/ipc/contract.js";
import type { ExportJobReport } from "@shared/app-job.js";
import { exportScope } from "./export-scope.js";
import { runExport } from "./export-run.js";
import { exportText } from "./messages/index.js";

/**
 * 창 없는 내보내기 화면(설계서 11.6절). 앱이 숨은 창에 ?job=export 로 띄운다.
 * 맡은 노트·폴더를 트리 순서로 펼쳐 내보내기 창과 같은 방법으로 내보내고 결과를 돌려준다.
 */

function collect(root: TreeCategoryNode): { readonly notes: Map<string, TreeNoteNode>; readonly folders: Map<string, TreeCategoryNode> } {
  const notes = new Map<string, TreeNoteNode>();
  const folders = new Map<string, TreeCategoryNode>();
  const walk = (node: TreeNode): void => {
    if (node.kind === "note") {
      notes.set(node.id, node);
      return;
    }
    folders.set(node.path, node);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return { notes, folders };
}

export async function runExportJob(): Promise<void> {
  try {
    const request = await window.devnote.job.exportRequest();
    const root = await window.devnote.vault.tree();
    const { notes, folders } = collect(root);
    const text = exportText();
    const pick = <T>(keys: readonly string[], from: ReadonlyMap<string, T>, notFound: (key: string) => string): T[] =>
      keys.map((key) => {
        const found = from.get(key);
        if (found === undefined) throw new Error(notFound(key));
        return found;
      });
    const scope = exportScope(root, { notes: pick(request.notes, notes, text.noteNotFound), categories: pick(request.folders, folders, text.folderNotFound) }, request.includeSubfolders);
    if (scope.notes.length === 0) throw new Error(text.noNotesToExport);
    const outcome = await runExport({ scope, format: request.format, includeToc: request.includeToc, pdfMargin: request.pdfMargin, path: request.path });
    const report: ExportJobReport = { path: outcome.report.path, bytes: outcome.report.bytes, noteCount: scope.notes.length, warnings: outcome.warnings };
    await window.devnote.job.done({ ok: true, value: report });
  } catch (cause) {
    await window.devnote.job.done({ ok: false, error: cause instanceof Error ? cause.message : String(cause) });
  }
}
