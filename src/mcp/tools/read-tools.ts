import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import { COMPOSITE_FILE, CURRENT_SCHEMA_VERSION, ORIGINAL_FILE, aiHiddenNotes, assetFile, isAiHiddenNote, type TreeCategory, type TreeNote } from "@main/vault/index.js";
import { IMAGE_ID_PATTERN, DIAGRAM_ID_PATTERN, NOTE_ID_PATTERN, validateDocument } from "@shared/schema/index.js";
import type { ImageId } from "@shared/vault-model/index.js";
import type { SearchHit, SearchOptions, UnreadableNote } from "@shared/search/index.js";
import type { BrokenHeadingLink } from "@main/search/search-index.js";
import { existsSync } from "node:fs";
import { ToolError, type ToolSpec } from "../protocol.js";
import { oneOf, optionalBoolean, optionalNumber, optionalString, requiredString } from "../tool-args.js";
import { FOLDER_SCHEMA, NOTE_ID_SCHEMA, type ToolContext } from "../tool-context.js";
import { describeNote, folderTitleOf, loadTree, normalizeFolderPath, requireFolder, requireNote, TOP_LEVEL, type VaultTree } from "../vault-notes.js";
import { diagramsOf, imagesOf, outlineOf, readableBody, sectionOf, splitNote } from "../note-parts.js";
import type { OpenedVault } from "../vault-access.js";
import { STYLE_GUIDE_PARTS, styleGuide } from "../style-guide.js";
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
export async function notesContaining(vault: OpenedVault, tree: VaultTree, needle: string): Promise<{ readonly id: string; readonly html: string }[]> {
  return findInNotes(vault, [...tree.notes.values()], needle);
}

/** AI 에게 숨긴 노트만 쓰는 그림인가. 그런 그림은 없는 것으로 답한다 */
export async function isHiddenImage(vault: OpenedVault, tree: VaultTree, imageId: string): Promise<boolean> {
  const needle = `data-img="${imageId}"`;
  if ((await findInNotes(vault, aiHiddenNotes(tree.full), needle)).length === 0) return false;
  return (await notesContaining(vault, tree, needle)).length === 0;
}

async function findInNotes(vault: OpenedVault, notes: readonly TreeNote[], needle: string): Promise<{ readonly id: string; readonly html: string }[]> {
  const found: { id: string; html: string }[] = [];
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
    await vault.search.refresh();
    const linking = (await vault.search.backlinks(note.id)).filter((other) => !isAiHiddenNote(tree.full, other.categoryPath, other.fileName));
    const long = await longNoteHint(vault, note.categoryPath, note.fileName);
    return [
      `Note ${describeNote(tree, note)}`,
      ...(long === null ? [] : [long]),
      `Folder path: ${note.categoryPath}`,
      `Modified: ${note.updated ?? "unknown"}`,
      linking.length === 0 ? "Linked from: no notes" : "Linked from:",
      ...linking.map((other) => `- ${other.title} (${other.id})`),
    ].join("\n");
  }
  if (DIAGRAM_ID_PATTERN.test(id)) {
    const places = await notesContaining(vault, tree, `data-id="${id}"`);
    const lines: string[] = [];
    for (const place of places) {
      const note = requireNote(tree, place.id);
      for (const diagram of diagramsOf(place.html).filter((item) => item.id === id)) {
        lines.push(
          `Diagram ${id} — diagram #${diagram.order} in note ${describeNote(tree, note)}${diagram.caption === "" ? "" : `, caption "${diagram.caption}"`}`,
          `\`\`\`${diagramEngineOf(diagram.code)}`,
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
    const path = (await isHiddenImage(vault, tree, id)) ? null : imageFileOf(vault, id);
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

/** 이보다 긴 본문은 통째로 읽기 전에 크기를 알린다 */
const LONG_NOTE_CHARS = 4000;

/** 긴 노트면 크기와 나눠 읽는 방법. 짧거나 제목이 없거나 읽지 못하면 null */
async function longNoteHint(vault: OpenedVault, categoryPath: string, fileName: string): Promise<string | null> {
  try {
    const body = splitNote(await vault.session.readNote(categoryPath, fileName)).body;
    if (body.length < LONG_NOTE_CHARS) return null;
    const sections = outlineOf(body).filter((item) => item.index > 0).length;
    if (sections < 2) return null;
    return `Long note: ${body.length} characters in ${sections} sections. Read the outline, then only the section you need (heading).`;
  } catch {
    return null;
  }
}

/** search_notes 의 field 값과 검색 엔진의 칸 */
const SEARCH_FIELDS = { title: "title", body: "body", code: "code", caption: "captions" } as const;

async function readVersion(vault: OpenedVault, noteId: string, versionId: string): Promise<string> {
  const known = await vault.session.versions(noteId);
  if (!known.some((item) => item.id === versionId)) throw new ToolError(`No version ${versionId} for this note. Get version IDs with list_versions.`);
  return vault.session.readVersion(noteId, versionId);
}

/** AI 에게 숨긴 노트를 뺀 검색 결과. 숨긴 것이 자리를 차지해 모자라면 더 찾는다 */
async function searchVisible(vault: OpenedVault, tree: VaultTree, query: string, options: SearchOptions, limit: number): Promise<SearchHit[]> {
  for (let fetched = limit + aiHiddenNotes(tree.full).length; ; fetched *= 2) {
    const hits = await vault.search.search(query, { ...options, limit: fetched });
    const visible = hits.filter((hit) => !isAiHiddenNote(tree.full, hit.categoryPath, hit.fileName));
    if (visible.length >= limit || hits.length < fetched) return visible.slice(0, limit);
  }
}

/** 한 노트에서 보일 형식 위반 수 */
const VIOLATIONS_PER_NOTE = 10;

/** 앱이 읽지 못하는(저장 형식에 맞지 않는) 노트와 고칠 곳(설계서 13절) */
async function checkNotes(context: ToolContext): Promise<string> {
  const vault = await context.vault.open();
  const tree = await loadTree(vault.session);
  const { full } = tree;
  await vault.search.refresh();
  const broken = (await vault.search.unreadable()).filter((note) => !isAiHiddenNote(full, note.categoryPath, note.fileName));
  const lines = [`DevNote storage format version: ${CURRENT_SCHEMA_VERSION}`];
  if (broken.length === 0) lines.push("No unreadable notes.");
  else await unreadableNoteLines(vault, broken, lines);
  brokenHeadingLinkLines(tree, await vault.search.brokenHeadingLinks(), lines);
  return lines.join("\n");
}

/** 가리키는 제목이 없는 제목 링크(설계서 4.6절). 숨긴 노트에 있거나 숨긴 노트를 가리키는 링크는 뺀다 */
function brokenHeadingLinkLines(tree: VaultTree, links: readonly BrokenHeadingLink[], lines: string[]): void {
  const shown = links.filter((link) => tree.notes.has(link.fromId) && tree.notes.has(link.toId));
  if (shown.length === 0) return;
  lines.push(
    `${countOf(shown.length, "broken heading link")}: the linked note exists but the heading doesn't (it was deleted, turned into a paragraph, or moved to another note). The app opens these links at the top of the note.`,
    "How to fix: read the linked note's outline with read_note, then point the link at the right heading (note://n_…#heading text) with edit_note, or link to the note itself.",
  );
  for (const link of shown) {
    const from = tree.notes.get(link.fromId);
    const to = tree.notes.get(link.toId);
    lines.push(`- In "${from?.title ?? ""}" (${link.fromId}): "${link.text}" → "${to?.title ?? ""}" (${link.toId}#${link.headingId})`);
  }
}

async function unreadableNoteLines(vault: OpenedVault, broken: readonly UnreadableNote[], lines: string[]): Promise<void> {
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
}

export function readTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "get_style_guide",
      title: "Read the style guide",
      description: "Returns the HTML format and writing rules for DevNote notes. Read it once before creating a note or making major edits.",
      inputSchema: {
        type: "object",
        properties: {
          part: { type: "string", enum: STYLE_GUIDE_PARTS, description: "text (default): body format, writing rules, diagrams (Mermaid, WaveDrom). images: marks on images and canvases (structure pictures). all: both, when the note will have marks or a canvas" },
        },
      },
      readOnly: true,
      run: async (args) => styleGuide(oneOf(optionalString(args, "part") ?? "text", STYLE_GUIDE_PARTS, "part")),
    },
    {
      name: "check_notes",
      title: "Find unreadable notes",
      description:
        "Returns the notes the DevNote app can't read (they don't match the storage format) and what to fix, along with how to fix them, and heading links whose heading no longer exists. Use it when notes open as read-only after an app update or after a file was edited in another program.",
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
        'The same search as "Search all notes" in the app. Space-separated words must all appear (AND), and "…" matches an exact phrase. Each note comes with its matching lines, so there\'s usually no need to read the whole note.',
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" },
          folder: { ...FOLDER_SCHEMA, description: "Search only within this folder. Defaults to everything." },
          field: { type: "string", enum: ["title", "body", "code", "caption"], description: "Search only this part of notes (code: code blocks, caption: image and diagram captions). Defaults to all." },
          limit: { type: "number", description: "Maximum number of notes (default 20)" },
        },
        required: ["query"],
      },
      readOnly: true,
      run: async (args) => {
        const query = requiredString(args, "query");
        const vault = await context.vault.open();
        const folder = optionalString(args, "folder");
        const field = optionalString(args, "field");
        const fieldFilter = field === undefined ? undefined : SEARCH_FIELDS[oneOf(field, ["title", "body", "code", "caption"] as const, "field")];
        const tree = await loadTree(vault.session);
        await vault.search.refresh();
        const options = { ...(folder === undefined ? {} : { scope: normalizeFolderPath(folder) }), ...(fieldFilter === undefined ? {} : { field: fieldFilter }) };
        const hits = await searchVisible(vault, tree, query, options, Math.max(1, Math.min(100, Math.floor(optionalNumber(args, "limit", 20)))));
        if (hits.length === 0) return `No notes match "${query}".`;
        const long = await Promise.all(hits.map((hit) => longNoteHint(vault, hit.categoryPath, hit.fileName)));
        const lines: string[] = [];
        hits.forEach((hit, index) => {
          lines.push(`${index + 1}. ${hit.title} (${hit.id ?? "no ID"}) · ${hit.categoryTitles === "" ? TOP_LEVEL : hit.categoryTitles}`);
          for (const line of hit.lines) lines.push(`   ${line.field === "body" ? "" : `[${line.field}] `}${line.snippet.cutBefore ? "…" : ""}${line.snippet.text}${line.snippet.cutAfter ? "…" : ""}`);
          if (hit.lines.length === 0 && hit.lead !== null) lines.push(`   ${hit.lead.text}`);
          const hint = long[index];
          if (hint !== null && hint !== undefined) lines.push(`   ${hint}`);
        });
        return lines.join("\n");
      },
    },
    {
      name: "find",
      title: "Find by ID",
      description:
        "Tells you what an ID the user copied from the app refers to and where it is. n_… (note: its folder and the notes that link to it), dg_… (diagram: the note that contains it and its Mermaid or WaveDrom code), img_… (image: the notes that use it and its file path).",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "An ID starting with n_, dg_, or img_" } }, required: ["id"] },
      readOnly: true,
      run: async (args) => findId(context, requiredString(args, "id")),
    },
    {
      name: "read_note",
      title: "Read a note",
      description:
        "Returns the note's title, folder, and body HTML. Text from the body can be used verbatim as old_text in edit_note. To change the body, use edit_note (part of it) or write_note (all of it); to change the title, use rename_note. Diagrams appear as Mermaid or WaveDrom code inside figure[data-diagram]. For a long note you only need part of, read the outline first, then just that section with heading.",
      inputSchema: {
        type: "object",
        properties: {
          id: NOTE_ID_SCHEMA,
          outline: { type: "boolean", description: "Return only the numbered list of headings and the size of each section, instead of the body" },
          heading: { type: "string", description: "Return only this section: the heading (its text, its number from the outline, or its heading ID h_…) and everything under it up to the next heading of the same or higher level" },
          version: { type: "string", description: "Read an earlier version (an ID from list_versions) instead of the current body" },
        },
        required: ["id"],
      },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const note = requireNote(tree, requiredString(args, "id"));
        const version = optionalString(args, "version");
        const html = version === undefined ? await vault.session.readNote(note.categoryPath, note.fileName) : await readVersion(vault, note.id, version);
        const body = splitNote(html).body;
        const heading = optionalString(args, "heading");
        const head = [
          `Note: "${note.title}" (${note.id})`,
          `Folder: ${folderTitleOf(tree, note.categoryPath)} (path: ${note.categoryPath})`,
          version === undefined ? `Modified: ${note.updated ?? "unknown"}` : `Version: ${version} (to bring it back, use restore_version)`,
        ];
        if (optionalBoolean(args, "outline", false)) {
          const outline = outlineOf(body);
          if (outline.length === 0) return [...head, "No headings. Read the whole body without outline."].join("\n");
          return [
            ...head,
            "----- Outline (number. heading [heading ID, if it has one] — characters in the section) -----",
            ...outline.map((item) => `${"  ".repeat(Math.max(0, item.level - 2))}${item.index}. ${item.text}${item.id === null ? "" : ` [${item.id}]`} — ${item.chars}`),
          ].join("\n");
        }
        const part = heading === undefined ? readableBody(body) : sectionOf(body, heading);
        return [
          ...head,
          heading === undefined ? "----- Body -----" : "----- Section -----",
          part,
        ].join("\n");
      },
    },
  ];
}

