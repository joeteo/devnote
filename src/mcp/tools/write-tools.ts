import { DIAGRAM_ID_PATTERN } from "@shared/schema/index.js";
import { ToolError, type ToolSpec } from "../protocol.js";
import { optionalBoolean, optionalString, requiredString } from "../tool-args.js";
import { FOLDER_SCHEMA, NOTE_ID_SCHEMA, writing, type ToolContext } from "../tool-context.js";
import { describeNote, folderTitleOf, loadTree, pastedId, requireFolder, requireNote } from "../vault-notes.js";
import { applyPosition, POSITION_NOTE, POSITION_PROPERTIES, readPosition, targetFolder } from "../placement.js";
import { diagramsOf, splitNote, withDiagramCode } from "../note-parts.js";
import { addedDiagramsLine, assertValidBody, saveNoteBody, saveNoteFile } from "../note-writer.js";
import { countOf } from "../counts.js";

/** 노트 쓰기 도구. 모두 저장 관문(스키마 검사·다이어그램 검사)을 지나고, 기록에 "AI:" 로 남는다 */

function countOccurrences(text: string, needle: string): number {
  let count = 0;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) count += 1;
  return count;
}

const BODY_SCHEMA = { type: "string", description: "Body HTML, without the h1 title. See get_style_guide for the format." } as const;

export function writeTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "create_note",
      title: "Create a note",
      description: `Creates a new note in a folder. If body is given, the body is filled in too. Returns the new note's ID and any new diagram IDs. For "create it below this note", pass that note's ID as after. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { folder: { ...FOLDER_SCHEMA, description: "Folder path to create it in. Optional when before or after is given." }, title: { type: "string", description: "Note title" }, body: BODY_SCHEMA, ...POSITION_PROPERTIES },
        required: ["title"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          if (title === "") throw new ToolError("title is empty.");
          const tree = await loadTree(vault.session);
          const position = readPosition(tree, args);
          const folder = targetFolder(tree, optionalString(args, "folder"), position, "folder");
          const body = optionalString(args, "body")?.trim() ?? "";
          // 본문이 틀렸으면 빈 노트를 남기지 않게 만들기 전에 본다
          if (body !== "") await assertValidBody(body);
          const created = await vault.session.createNote(folder.path, title, "ai");
          if (!created.outcome.ok) throw new ToolError(`Couldn't create the note: ${created.outcome.violations[0]?.detail ?? "format error"}`);
          const note = { ...created.outcome.record, kind: "note" as const };
          const saved = body === "" ? "" : await saveNoteBody(vault, note, body);
          if (position !== null) await applyPosition(vault, folder.path, note.fileName, position);
          return `Created note: "${note.title}" (${note.id}, folder: ${folderTitleOf(tree, folder.path)})${addedDiagramsLine("", saved)}`;
        }),
    },
    {
      name: "write_note",
      title: "Replace a note's body",
      description: "Replaces the whole note body with body. The title and ID stay the same. For partial edits, use edit_note instead.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA, body: BODY_SCHEMA }, required: ["id", "body"] },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const before = await vault.session.readNote(note.categoryPath, note.fileName);
          const saved = await saveNoteBody(vault, note, requiredString(args, "body"));
          return `Saved the body: ${describeNote(tree, note)}${addedDiagramsLine(before, saved)}`;
        }),
    },
    {
      name: "edit_note",
      title: "Edit part of a note",
      description:
        "Finds old_text in the body and replaces it with new_text. old_text must match the read_note body exactly. If it appears more than once, pass replace_all or include more surrounding text. Returns the IDs of any new diagrams, so there's no need to read the note again.",
      inputSchema: {
        type: "object",
        properties: {
          id: NOTE_ID_SCHEMA,
          old_text: { type: "string", description: "The part to replace (exactly as in the body HTML)" },
          new_text: { type: "string", description: "New content (HTML)" },
          replace_all: { type: "boolean", description: "Replace every occurrence (default false)" },
        },
        required: ["id", "old_text", "new_text"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const oldText = requiredString(args, "old_text");
          const newText = requiredString(args, "new_text");
          if (oldText === "") throw new ToolError("old_text is empty.");
          const before = await vault.session.readNote(note.categoryPath, note.fileName);
          const body = splitNote(before).body;
          const count = countOccurrences(body, oldText);
          if (count === 0) throw new ToolError("Couldn't find old_text in the body. Read the current body with read_note and pass the text exactly, including indentation.");
          const all = optionalBoolean(args, "replace_all", false);
          if (count > 1 && !all) throw new ToolError(`old_text appears ${count} times in the body. Add surrounding text so it matches only once, or pass replace_all.`);
          const saved = await saveNoteBody(vault, note, all ? body.split(oldText).join(newText) : body.replace(oldText, () => newText));
          return `Replaced ${countOf(all ? count : 1, "occurrence")}: ${describeNote(tree, note)}${addedDiagramsLine(before, saved)}`;
        }),
    },
    {
      name: "edit_diagram",
      title: "Edit a diagram",
      description:
        "Replaces the Mermaid code of a diagram (dg_…). Any diagram type works (flowchart, sequence, state, class, and more); it only checks that Mermaid can render it. If the same ID is in more than one note, also pass note_id.",
      inputSchema: {
        type: "object",
        properties: {
          diagram_id: { type: "string", description: "Diagram ID (starts with dg_)" },
          code: { type: "string", description: "New Mermaid code" },
          note_id: { ...NOTE_ID_SCHEMA, description: "The note that contains the diagram (only when the same ID is in more than one note)" },
        },
        required: ["diagram_id", "code"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const diagramId = pastedId(requiredString(args, "diagram_id"), "dg");
          if (!DIAGRAM_ID_PATTERN.test(diagramId)) throw new ToolError(`Not a diagram ID: ${diagramId}`);
          const code = requiredString(args, "code").replace(/\s+$/, "");
          const tree = await loadTree(vault.session);
          const noteId = optionalString(args, "note_id");
          const candidates = noteId === undefined ? [...tree.notes.values()] : [requireNote(tree, noteId)];
          const places = [];
          for (const note of candidates) {
            const html = await vault.session.readNote(note.categoryPath, note.fileName).catch(() => "");
            if (html.includes(`data-id="${diagramId}"`)) places.push({ note, html });
          }
          const place = places[0];
          if (place === undefined) throw new ToolError(`Couldn't find diagram ${diagramId}.`);
          if (places.length > 1) throw new ToolError(`Diagram ${diagramId} is in more than one note: ${places.map((item) => item.note.id).join(", ")}. Pass note_id.`);
          const after = withDiagramCode(place.html, diagramId, code);
          if (after === null) throw new ToolError(`Couldn't find diagram ${diagramId}.`);
          const saved = await saveNoteFile(vault, place.note, place.html, after);
          const diagram = diagramsOf(saved).find((item) => item.id === diagramId);
          return `Edited diagram #${diagram?.order ?? "?"} in note ${describeNote(tree, place.note)}`;
        }),
    },
    {
      name: "rename_note",
      title: "Rename a note",
      description: "Changes the note title (and its file name). For a folder note, the folder is renamed too.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA, title: { type: "string", description: "New title" } }, required: ["id", "title"] },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          if (title === "") throw new ToolError("title is empty.");
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const folder = tree.folders.get(note.categoryPath);
          if (folder !== undefined && folder.introNoteId === note.id) {
            await vault.session.renameCategory(folder.path, title);
            return `Renamed the folder note and its folder to "${title}".`;
          }
          const outcome = await vault.session.renameNote(note.categoryPath, note.fileName, title, "ai");
          if (!outcome.ok) throw new ToolError(`Couldn't rename the note: ${outcome.violations[0]?.detail ?? "format error"}`);
          return `Renamed: "${title}" (${note.id})`;
        }),
    },
    {
      name: "move_note",
      title: "Move a note",
      description: `Moves a note to another folder or to a new position in the same folder. The app updates note links and image paths. For "move this note to the top", pass only at: "first". ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { id: NOTE_ID_SCHEMA, folder: { ...FOLDER_SCHEMA, description: "Destination folder path. Defaults to the current folder (or the before/after anchor's folder)." }, ...POSITION_PROPERTIES },
        required: ["id"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const position = readPosition(tree, args);
          if (position?.placement.side === "before" || position?.placement.side === "after") {
            if (position.parentPath === note.categoryPath && position.placement.anchor === note.fileName) throw new ToolError("An item can't be its own anchor.");
          }
          const folder = targetFolder(tree, optionalString(args, "folder"), position, "folder", note.categoryPath);
          if (folder.path === note.categoryPath && position === null) return "It's already in that folder.";
          const fileName = folder.path === note.categoryPath ? note.fileName : (await vault.session.moveNote(note.categoryPath, note.fileName, folder.path, "ai")).fileName;
          if (position !== null) await applyPosition(vault, folder.path, fileName, position);
          return folder.path === note.categoryPath ? `Reordered: "${note.title}" (${folderTitleOf(tree, folder.path)})` : `Moved: "${note.title}" → ${folderTitleOf(tree, folder.path)}`;
        }),
    },
    {
      name: "delete_note",
      title: "Delete a note",
      description: "Moves the note to the DevNote trash, where it can be restored in the app for 30 days. Use only when the user asks to delete it.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          await vault.session.trashNote(note.categoryPath, note.fileName, "ai");
          return `Moved to trash: ${describeNote(tree, note)}`;
        }),
    },
    {
      name: "create_folder",
      title: "Create a folder",
      description: `Creates a new folder inside parent and returns its path. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { parent: { ...FOLDER_SCHEMA, description: "Parent folder path (an empty string for the top level). Optional when before or after is given." }, title: { type: "string", description: "Folder name" }, ...POSITION_PROPERTIES },
        required: ["title"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          if (title === "") throw new ToolError("title is empty.");
          const tree = await loadTree(vault.session);
          const position = readPosition(tree, args);
          const parent = targetFolder(tree, optionalString(args, "parent"), position, "parent");
          const created = await vault.session.createCategory(parent.path, title);
          if (position !== null) await applyPosition(vault, parent.path, created.path.split("/").pop() ?? "", position);
          return `Created folder: "${title}" — path: ${created.path}`;
        }),
    },
    {
      name: "rename_folder",
      title: "Rename a folder",
      description: "Changes the folder's display name. Its path stays the same.",
      inputSchema: { type: "object", properties: { folder: FOLDER_SCHEMA, title: { type: "string", description: "New name" } }, required: ["folder", "title"] },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          const tree = await loadTree(vault.session);
          const folder = requireFolder(tree, requiredString(args, "folder"));
          if (folder.path === "" || title === "") throw new ToolError("The top-level folder can't be renamed, and title can't be empty.");
          await vault.session.renameCategory(folder.path, title);
          return `Renamed the folder to "${title}".`;
        }),
    },
    {
      name: "move_folder",
      title: "Move a folder",
      description: `Moves a folder and its notes into new_parent, or to a new position under the same parent, and returns the new path. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { folder: FOLDER_SCHEMA, new_parent: { ...FOLDER_SCHEMA, description: "Destination parent folder path. Defaults to the current parent (or the before/after anchor's folder)." }, ...POSITION_PROPERTIES },
        required: ["folder"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const folder = requireFolder(tree, requiredString(args, "folder"));
          if (folder.path === "") throw new ToolError("The top-level folder can't be moved.");
          const segments = folder.path.split("/");
          const currentParent = segments.slice(0, -1).join("/");
          const position = readPosition(tree, args);
          if ((position?.placement.side === "before" || position?.placement.side === "after") && position.parentPath === currentParent && position.placement.anchor === segments[segments.length - 1]) {
            throw new ToolError("An item can't be its own anchor.");
          }
          const parent = targetFolder(tree, optionalString(args, "new_parent"), position, "new_parent", currentParent);
          if (parent.path === folder.path || parent.path.startsWith(`${folder.path}/`)) throw new ToolError("A folder can't be moved into itself or one of its subfolders.");
          if (parent.path === currentParent && position === null) return "It's already in that folder.";
          const path = parent.path === currentParent ? folder.path : (await vault.session.moveCategory(folder.path, parent.path, "ai")).path;
          if (position !== null) await applyPosition(vault, parent.path, path.split("/").pop() ?? "", position);
          return parent.path === currentParent ? `Reordered: "${folder.title}" — path: ${path}` : `Moved: "${folder.title}" — new path: ${path}`;
        }),
    },
    {
      name: "delete_folder",
      title: "Delete a folder",
      description: "Moves the folder and its notes to the DevNote trash, where they can be restored in the app for 30 days. Use only when the user asks to delete it.",
      inputSchema: { type: "object", properties: { folder: FOLDER_SCHEMA }, required: ["folder"] },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const folder = requireFolder(tree, requiredString(args, "folder"));
          if (folder.path === "") throw new ToolError("The top-level folder can't be deleted.");
          await vault.session.trashCategory(folder.path, "ai");
          return `Moved to trash: folder "${folder.title}" (${countOf(folder.noteCount, "note")})`;
        }),
    },
  ];
}

