import { COMPOSITE_FILE, CURRENT_SCHEMA_VERSION, ORIGINAL_FILE, assetFile, type TreeCategory } from "@main/vault/index.js";
import { IMAGE_ID_PATTERN, DIAGRAM_ID_PATTERN, NOTE_ID_PATTERN, validateDocument } from "@shared/schema/index.js";
import type { ImageId } from "@shared/vault-model/index.js";
import { existsSync } from "node:fs";
import { ToolError, type ToolSpec } from "../protocol.js";
import { optionalNumber, optionalString, requiredString } from "../tool-args.js";
import { FOLDER_SCHEMA, NOTE_ID_SCHEMA, type ToolContext } from "../tool-context.js";
import { describeNote, folderTitleOf, loadTree, normalizeFolderPath, requireFolder, requireNote, TOP_LEVEL, type VaultTree } from "../vault-notes.js";
import { diagramsOf, imagesOf, splitNote } from "../note-parts.js";
import type { OpenedVault } from "../vault-access.js";
import { STYLE_GUIDE } from "../style-guide.js";
import { countOf } from "../counts.js";

/** 읽기 도구: 작성 규칙, 트리, 검색, ID 찾기, 노트 읽기 */

function treeLines(tree: VaultTree, folder: TreeCategory, indent: string, into: string[]): void {
  for (const child of folder.children) {
    if (child.kind === "note") {
      const intro = folder.introNoteId === child.id ? " · folder note" : "";
      into.push(`${indent}- ${child.title} (${child.id}${intro})`);
      continue;
    }
    into.push(`${indent}[folder] ${child.title} — path: ${child.path} (${countOf(child.noteCount, "note")})`);
    treeLines(tree, child, `${indent}  `, into);
  }
}

/** 이 문자열을 담은 노트들. ID 찾기에 쓴다 */
async function notesContaining(vault: OpenedVault, tree: VaultTree, needle: string): Promise<{ readonly id: string; readonly html: string }[]> {
  const found: { id: string; html: string }[] = [];
  const notes = [...tree.notes.values()];
  for (let start = 0; start < notes.length; start += 50) {
    const batch = notes.slice(start, start + 50);
    const files = await Promise.all(batch.map((note) => vault.session.readNote(note.categoryPath, note.fileName).catch(() => "")));
    files.forEach((html, index) => {
      const note = batch[index];
      if (note !== undefined && html.includes(needle)) found.push({ id: note.id, html });
    });
  }
  return found;
}

/** 합성 결과(composite.png), 없으면 원본 */
export function imageFileOf(vault: OpenedVault, imageId: string): string | null {
  for (const name of [COMPOSITE_FILE, ORIGINAL_FILE] as const) {
    const path = assetFile(vault.session.layout, imageId as ImageId, name);
    if (existsSync(path)) return path;
  }
  return null;
}

async function findId(context: ToolContext, rawId: string): Promise<string> {
  const id = /\b(n|dg|img)_[0-9a-f]{12}\b/.exec(rawId)?.[0] ?? rawId.trim();
  const vault = await context.vault.open();
  const tree = await loadTree(vault.session);
  if (NOTE_ID_PATTERN.test(id)) {
    const note = requireNote(tree, id);
    return `Note ${describeNote(tree, note)}\nFolder path: ${note.categoryPath}\nModified: ${note.updated ?? "unknown"}`;
  }
  if (DIAGRAM_ID_PATTERN.test(id)) {
    const places = await notesContaining(vault, tree, `data-id="${id}"`);
    const lines: string[] = [];
    for (const place of places) {
      const note = requireNote(tree, place.id);
      for (const diagram of diagramsOf(place.html).filter((item) => item.id === id)) {
        lines.push(
          `Diagram ${id} — diagram #${diagram.order} in note ${describeNote(tree, note)}${diagram.caption === "" ? "" : `, caption "${diagram.caption}"`}`,
          "```mermaid",
          diagram.code,
          "```",
        );
      }
    }
    if (lines.length === 0) throw new ToolError(`Couldn't find diagram ${id}. It may have been removed from the note or not saved yet.`);
    if (places.length > 1) lines.push("The same ID is in more than one note (a copied note). Pass note_id to edit_diagram when editing it.");
    return lines.join("\n");
  }
  if (IMAGE_ID_PATTERN.test(id)) {
    const places = await notesContaining(vault, tree, `data-img="${id}"`);
    const path = imageFileOf(vault, id);
    const lines = [`Image ${id}`, `File: ${path ?? "(not found)"}`];
    for (const place of places) {
      const note = requireNote(tree, place.id);
      for (const image of imagesOf(place.html).filter((item) => item.id === id)) {
        lines.push(`- Note ${describeNote(tree, note)}${image.caption === "" ? "" : `, caption "${image.caption}"`}`);
      }
    }
    if (places.length === 0) lines.push("No note uses this image.");
    return lines.join("\n");
  }
  throw new ToolError(`Unknown ID: ${id}. DevNote IDs start with n_ (note), dg_ (diagram), or img_ (image).`);
}

/** 한 노트에서 보일 형식 위반 수 */
const VIOLATIONS_PER_NOTE = 10;

/** 앱이 읽지 못하는(저장 형식에 맞지 않는) 노트와 고칠 곳(설계서 13절) */
async function checkNotes(context: ToolContext): Promise<string> {
  const vault = await context.vault.open();
  await vault.search.refresh();
  const broken = await vault.search.unreadable();
  const lines = [`DevNote storage format version: ${CURRENT_SCHEMA_VERSION}`];
  if (broken.length === 0) {
    lines.push("No unreadable notes.");
    return lines.join("\n");
  }
  lines.push(
    `${countOf(broken.length, "unreadable note")}. The app opens them as read-only.`,
    "How to fix: read the current format with get_style_guide, read each note with read_note, and rewrite the whole body in the correct format with write_note. Don't drop elements the format doesn't allow; move their content into the closest allowed element (paragraph, code block, table, etc.) so nothing is lost.",
  );
  for (const note of broken) {
    lines.push(`- ${note.title === "" ? note.fileName : note.title}${note.id === null ? " (no ID)" : ` (${note.id})`} — folder path: ${note.categoryPath}`);
    const html = await vault.session.readNote(note.categoryPath, note.fileName).catch(() => null);
    const result = html === null ? null : validateDocument(html);
    if (result === null || result.ok) {
      lines.push(`  · ${note.reason}`);
      continue;
    }
    for (const violation of result.violations.slice(0, VIOLATIONS_PER_NOTE)) lines.push(`  · ${violation.path}: ${violation.detail}`);
    if (result.violations.length > VIOLATIONS_PER_NOTE) lines.push(`  · and ${result.violations.length - VIOLATIONS_PER_NOTE} more`);
  }
  return lines.join("\n");
}

export function readTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "get_style_guide",
      title: "Read the style guide",
      description: "Returns the HTML format and writing rules for DevNote notes. Read it once before creating a note or making major edits.",
      inputSchema: { type: "object", properties: {} },
      readOnly: true,
      run: async () => STYLE_GUIDE,
    },
    {
      name: "check_notes",
      title: "Find unreadable notes",
      description:
        "Returns the notes the DevNote app can't read (they don't match the storage format) and what to fix, along with how to fix them. Use it when notes open as read-only after an app update or after a file was edited in another program.",
      inputSchema: { type: "object", properties: {} },
      readOnly: true,
      run: async () => checkNotes(context),
    },
    {
      name: "get_tree",
      title: "View the note tree",
      description: "The tree of folders and notes, in the same order as the app's sidebar. Get note IDs and folder paths here.",
      inputSchema: { type: "object", properties: { folder: { ...FOLDER_SCHEMA, description: "Show only this folder's contents. Defaults to everything." } } },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const folder = requireFolder(tree, optionalString(args, "folder") ?? "");
        const lines = [`Vault: ${vault.root}`, `[folder] ${folderTitleOf(tree, folder.path)} — path: ${folder.path} (${countOf(folder.noteCount, "note")})`];
        treeLines(tree, folder, "  ", lines);
        return lines.join("\n");
      },
    },
    {
      name: "search_notes",
      title: "Search notes",
      description:
        'The same search as "Search all notes" in the app. Space-separated words must all appear (AND), "…" matches an exact phrase, and a leading title:, body:, code:, or caption: searches only that field.',
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" },
          folder: { ...FOLDER_SCHEMA, description: "Search only within this folder. Defaults to everything." },
          limit: { type: "number", description: "Maximum number of notes (default 20)" },
        },
        required: ["query"],
      },
      readOnly: true,
      run: async (args) => {
        const query = requiredString(args, "query");
        const vault = await context.vault.open();
        const folder = optionalString(args, "folder");
        await vault.search.refresh();
        const hits = await vault.search.search(query, { ...(folder === undefined ? {} : { scope: normalizeFolderPath(folder) }), limit: Math.max(1, Math.min(100, optionalNumber(args, "limit", 20))) });
        if (hits.length === 0) return `No notes match "${query}".`;
        const lines: string[] = [];
        hits.forEach((hit, index) => {
          lines.push(`${index + 1}. ${hit.title} (${hit.id ?? "no ID"}) · ${hit.categoryTitles === "" ? TOP_LEVEL : hit.categoryTitles}`);
          for (const line of hit.lines) lines.push(`   ${line.field === "body" ? "" : `[${line.field}] `}${line.snippet.cutBefore ? "…" : ""}${line.snippet.text}${line.snippet.cutAfter ? "…" : ""}`);
          if (hit.lines.length === 0 && hit.lead !== null) lines.push(`   ${hit.lead.text}`);
        });
        return lines.join("\n");
      },
    },
    {
      name: "find",
      title: "Find by ID",
      description:
        "Tells you what an ID the user copied from the app refers to and where it is. n_… (note), dg_… (diagram: the note that contains it and its Mermaid code), img_… (image: the notes that use it and its file path).",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "An ID starting with n_, dg_, or img_" } }, required: ["id"] },
      readOnly: true,
      run: async (args) => findId(context, requiredString(args, "id")),
    },
    {
      name: "read_note",
      title: "Read a note",
      description:
        "Returns the note's title, folder, and body HTML. Text from the body can be used verbatim as old_text in edit_note. Diagrams appear as Mermaid code inside figure[data-diagram].",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const note = requireNote(tree, requiredString(args, "id"));
        const html = await vault.session.readNote(note.categoryPath, note.fileName);
        return [
          `Note: "${note.title}" (${note.id})`,
          `Folder: ${folderTitleOf(tree, note.categoryPath)} (path: ${note.categoryPath})`,
          `Modified: ${note.updated ?? "unknown"}`,
          "To change the body, use edit_note (part of it) or write_note (all of it). To change the title, use rename_note.",
          "----- Body -----",
          splitNote(html).body,
        ].join("\n");
      },
    },
  ];
}

