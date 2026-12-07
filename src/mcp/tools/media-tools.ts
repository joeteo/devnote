import { extname, isAbsolute } from "node:path";
import type { ExportFormat, PdfMargin } from "@shared/export.js";
import { NOTE_ID_PATTERN } from "@shared/schema/index.js";
import { ToolError, type ToolSpec } from "../protocol.js";
import { oneOf, optionalBoolean, optionalString, requiredString, requiredStringList } from "../tool-args.js";
import { NOTE_ID_SCHEMA, writing, type ToolContext } from "../tool-context.js";
import { folderTitleOf, loadTree, requireFolder, requireNote } from "../vault-notes.js";
import { noteMaterial } from "../note-material.js";
import { imageFileOf } from "./read-tools.js";
import { countOf } from "../counts.js";

/** 내보내기(앱과 같은 HTML·PDF·마크다운), 재가공 재료 */

const FORMATS: readonly ExportFormat[] = ["html", "pdf", "markdown"];
const MARGINS: readonly PdfMargin[] = ["normal", "narrow", "wide"];
const EXTENSION: Readonly<Record<ExportFormat, string>> = { html: ".html", pdf: ".pdf", markdown: ".md" };

export function mediaTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "export_notes",
      title: "Export",
      description:
        "Exports notes and folders exactly like the app's Export: HTML (a single file with fonts and images embedded), PDF (A4), or Markdown (images in a .assets folder next to it). Multiple targets are combined into one file in tree order.",
      inputSchema: {
        type: "object",
        properties: {
          targets: { type: "array", items: { type: "string" }, description: "Note IDs (n_…) or folder paths" },
          format: { type: "string", enum: FORMATS, description: "html · pdf · markdown" },
          output_path: { type: "string", description: "Absolute path of the file to write (the extension is matched to the format)" },
          include_toc: { type: "boolean", description: "Include a table of contents (default false): on the left in HTML, on the first page in PDF, at the top in Markdown" },
          include_subfolders: { type: "boolean", description: "Include subfolders when a folder is given (default true)" },
          pdf_margin: { type: "string", enum: MARGINS, description: "PDF margins (default normal)" },
        },
        required: ["targets", "format", "output_path"],
      },
      readOnly: false,
      run: async (args) => {
        const format = oneOf(requiredString(args, "format"), FORMATS, "format");
        let path = requiredString(args, "output_path");
        if (!isAbsolute(path)) throw new ToolError("output_path must be an absolute path.");
        if (extname(path).toLowerCase() !== EXTENSION[format]) path = `${path}${EXTENSION[format]}`;
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const notes: string[] = [];
        const folders: string[] = [];
        for (const target of requiredStringList(args, "targets")) {
          if (NOTE_ID_PATTERN.test(target.trim())) notes.push(requireNote(tree, target).id);
          else folders.push(requireFolder(tree, target).path);
        }
        const report = await context.jobs.exportNotes(vault.root, {
          notes,
          folders,
          includeSubfolders: optionalBoolean(args, "include_subfolders", true),
          format,
          includeToc: optionalBoolean(args, "include_toc", false),
          pdfMargin: oneOf(optionalString(args, "pdf_margin") ?? "normal", MARGINS, "pdf_margin"),
          path,
        });
        return [`Exported: ${report.path} (${countOf(report.noteCount, "note")}, ${Math.round(report.bytes / 1024)} KB)`, ...report.warnings].join("\n");
      },
    },
    {
      name: "export_note_for_ai",
      title: "Get material for other documents",
      description:
        "Returns JSON material for turning a note into another document such as PowerPoint or Word: the heading structure (outline), semantic blocks (paragraphs, lists, code, tables, Mermaid diagrams, equations, etc.), and the absolute file path of each image (path).",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const note = requireNote(tree, requiredString(args, "id"));
        const html = await vault.session.readNote(note.categoryPath, note.fileName);
        const material = noteMaterial(html, (imageId) => imageFileOf(vault, imageId));
        const assets = material.blocks.filter((block) => block.type === "image");
        return JSON.stringify({ id: note.id, title: note.title, folder: folderTitleOf(tree, note.categoryPath), ...material, assets }, null, 2);
      },
    },
  ];
}
