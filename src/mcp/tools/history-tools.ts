import { ORIGINAL_FILE, assetFile, isAiHiddenFolder, type TrashEntry, type TreeNote } from "@main/vault/index.js";
import { NOTE_WIDTH } from "@shared/render/note-width.js";
import { NO_EDITS } from "@shared/scene/marks.js";
import type { OpenedVault } from "../vault-access.js";
import { ToolError, type ToolSpec } from "../protocol.js";
import { requiredString } from "../tool-args.js";
import { NOTE_ID_SCHEMA, writing, type ToolContext } from "../tool-context.js";
import { describeNote, folderTitleOf, loadTree, requireNote, TOP_LEVEL, type VaultTree } from "../vault-notes.js";
import { countOf } from "../counts.js";

/** 버전 기록과 휴지통(설계서 7절). 앱의 버전 기록 창·휴지통과 같은 기능이다 */

const AUTHOR: Readonly<Record<string, string>> = { user: "user", ai: "AI", external: "another program", restore: "restored" };

/** AI 에게 숨긴 것을 뺀 휴지통. 지운 뒤에 원래 폴더를 숨겼어도 뺀다 */
async function visibleTrash(vault: OpenedVault, tree: VaultTree): Promise<readonly TrashEntry[]> {
  return (await vault.session.trashEntries()).filter((entry) => entry.aiHidden !== true && !isAiHiddenFolder(tree.full, entry.parentPath));
}

/** 되돌릴 버전에서 장면이 지금과 다른 그림의 합성 그림. 하나라도 그리지 못하면 되돌리지 않는다 */
async function restoredComposites(context: ToolContext, vault: OpenedVault, note: TreeNote, version: string): Promise<ReadonlyMap<string, Uint8Array>> {
  const changed = await vault.session.changedVersionScenes(note.id, version);
  if (changed.length === 0) return new Map();
  const drawings = changed.map(({ imageId, scene }) => ({ original: assetFile(vault.session.layout, imageId, ORIGINAL_FILE), scene, edits: NO_EDITS, noteWidth: NOTE_WIDTH }));
  try {
    const drawn = await context.jobs.drawMarks(vault.session.config.appearance.bodyFont, drawings);
    return new Map(changed.flatMap(({ imageId }, index) => (drawn[index] === undefined ? [] : [[imageId, drawn[index].png] as const])));
  } catch (cause) {
    throw new ToolError(`Nothing was restored. Couldn't draw the images of that version: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
}

export function historyTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "list_versions",
      title: "List a note's versions",
      description:
        'Lists the saved versions of a note, newest first, with who made each one (user, AI, another program, or restored). Read one with read_note and version, or bring it back with restore_version. Versions are kept for 30 days (the latest 10 always).',
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const note = requireNote(tree, requiredString(args, "id"));
        const versions = await vault.session.versions(note.id);
        if (versions.length === 0) return `No saved versions: ${describeNote(tree, note)}`;
        return [`Versions of ${describeNote(tree, note)}, newest first (version ID · saved at · by):`, ...versions.map((version) => `- ${version.id} · ${version.at} · ${AUTHOR[version.author] ?? version.author}`)].join("\n");
      },
    },
    {
      name: "restore_version",
      title: "Restore a note version",
      description: "Replaces the note's body and the marks on its images with an earlier version from list_versions. The title stays. The current content is kept as a version first, so this can be undone the same way.",
      inputSchema: {
        type: "object",
        properties: { id: NOTE_ID_SCHEMA, version: { type: "string", description: "Version ID from list_versions" } },
        required: ["id", "version"],
      },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const version = requiredString(args, "version");
          if (!(await vault.session.versions(note.id)).some((item) => item.id === version)) throw new ToolError(`No version ${version} for this note. Get version IDs with list_versions.`);
          const outcome = await vault.session.restoreVersion(note.categoryPath, note.fileName, version, await restoredComposites(context, vault, note, version));
          if (!outcome.ok) throw new ToolError(`Couldn't restore the version: ${outcome.violations[0]?.detail ?? "format error"}`);
          return `Restored ${describeNote(tree, note)} to version ${version}. The content before restoring was kept as a version.`;
        }),
    },
    {
      name: "list_trash",
      title: "List the trash",
      description: "Lists deleted notes and folders in the DevNote trash, newest first. Restore one with restore_from_trash. Items stay for 30 days.",
      inputSchema: { type: "object", properties: {} },
      readOnly: true,
      run: async () => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const entries = await visibleTrash(vault, tree);
        if (entries.length === 0) return "The trash is empty.";
        return [
          "Trash, newest first (trash ID · what · was in · deleted at · by):",
          ...entries.map((entry) => {
            const what = entry.kind === "note" ? `note "${entry.title}"` : `folder "${entry.title}" (${countOf(entry.noteIds.length, "note")})`;
            const place = entry.parentPath === "" ? TOP_LEVEL : folderTitleOf(tree, entry.parentPath);
            return `- ${entry.id} · ${what} · ${place} · ${entry.deletedAt} · ${AUTHOR[entry.author] ?? entry.author}`;
          }),
        ].join("\n");
      },
    },
    {
      name: "restore_from_trash",
      title: "Restore from the trash",
      description: "Puts a deleted note or folder from list_trash back where it was. If its folder no longer exists, it goes to the top level.",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "Trash ID from list_trash (starts with t_)" } }, required: ["id"] },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const id = requiredString(args, "id").trim();
          const entries = await visibleTrash(vault, await loadTree(vault.session));
          if (!entries.some((entry) => entry.id === id)) throw new ToolError(`No item ${id} in the trash. Get trash IDs with list_trash.`);
          const restored = await vault.session.restoreTrashEntry(id);
          const tree = await loadTree(vault.session);
          const moved = restored.movedToRoot ? " Its folder no longer exists, so it went to the top level." : "";
          if (restored.kind === "note") {
            const note = tree.notes.get(restored.noteId);
            return `Restored ${note === undefined ? `note ${restored.noteId}` : describeNote(tree, note)}.${moved}`;
          }
          return `Restored folder — path: ${restored.path}.${moved}`;
        }),
    },
  ];
}
