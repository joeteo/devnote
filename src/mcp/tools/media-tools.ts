import { readFile, stat } from "node:fs/promises";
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

/** 이미지 넣기, 내보내기(앱과 같은 HTML·PDF·마크다운), 재가공 재료 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** 이미지 파일 크기 한도. 캡처 한 장은 보통 수 MB 다 */
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const FORMATS: readonly ExportFormat[] = ["html", "pdf", "markdown"];
const MARGINS: readonly PdfMargin[] = ["normal", "narrow", "wide"];
const EXTENSION: Readonly<Record<ExportFormat, string>> = { html: ".html", pdf: ".pdf", markdown: ".md" };

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mediaTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "import_image",
      title: "Import an image",
      description:
        "Adds an image file (PNG, JPEG, etc.) to the vault and returns figure HTML for the note body. The image shows up in the note only after you insert that HTML where you want it with edit_note or write_note.",
      inputSchema: {
        type: "object",
        properties: {
          file_path: { type: "string", description: "Absolute path of the image file" },
          caption: { type: "string", description: "Caption below the image (recommended)" },
        },
        required: ["file_path"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const path = requiredString(args, "file_path");
          if (!isAbsolute(path)) throw new ToolError("file_path must be an absolute path.");
          const info = await stat(path).catch(() => null);
          if (info === null || !info.isFile()) throw new ToolError(`File not found: ${path}`);
          if (info.size > MAX_IMAGE_BYTES) throw new ToolError("The image is too large (over 50 MB).");
          const bytes = await readFile(path);
          const isPng = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
          const png = isPng ? bytes : await context.jobs.convertImage(path);
          const imported = await vault.session.importImage(png, "ai");
          const caption = optionalString(args, "caption")?.trim() ?? "";
          const figure = `<figure data-img="${imported.imageId}"><img src="" width="${imported.width}" height="${imported.height}">${caption === "" ? "" : `<figcaption>${escapeHtml(caption)}</figcaption>`}</figure>`;
          return [`Imported the image (${imported.imageId}, ${imported.width}×${imported.height}). Insert the HTML below where you want it in the note body (the app fills in the img src):`, figure].join("\n");
        }),
    },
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
