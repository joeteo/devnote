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
      title: "이미지 가져오기",
      description:
        "이미지 파일(PNG·JPEG 등)을 Vault 에 넣고, 노트 본문에 넣을 figure HTML 을 돌려준다. 돌려받은 HTML 을 edit_note·write_note 로 원하는 자리에 넣어야 노트에 보인다.",
      inputSchema: {
        type: "object",
        properties: {
          file_path: { type: "string", description: "이미지 파일의 절대 경로" },
          caption: { type: "string", description: "이미지 아래 캡션(권장)" },
        },
        required: ["file_path"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const path = requiredString(args, "file_path");
          if (!isAbsolute(path)) throw new ToolError("file_path 는 절대 경로여야 합니다.");
          const info = await stat(path).catch(() => null);
          if (info === null || !info.isFile()) throw new ToolError(`파일을 찾지 못했습니다: ${path}`);
          if (info.size > MAX_IMAGE_BYTES) throw new ToolError("이미지가 너무 큽니다(50MB 넘음).");
          const bytes = await readFile(path);
          const isPng = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
          const png = isPng ? bytes : await context.jobs.convertImage(path);
          const imported = await vault.session.importImage(png, "ai");
          const caption = optionalString(args, "caption")?.trim() ?? "";
          const figure = `<figure data-img="${imported.imageId}"><img src="" width="${imported.width}" height="${imported.height}">${caption === "" ? "" : `<figcaption>${escapeHtml(caption)}</figcaption>`}</figure>`;
          return [`이미지를 넣었습니다(${imported.imageId}, ${imported.width}×${imported.height}). 아래 HTML 을 노트 본문의 원하는 자리에 넣으세요(img 의 src 는 앱이 채웁니다):`, figure].join("\n");
        }),
    },
    {
      name: "export_notes",
      title: "내보내기",
      description:
        "노트·폴더를 앱의 내보내기와 똑같이 HTML(파일 하나에 글꼴·이미지 포함)·PDF(A4)·마크다운(이미지는 옆 .assets 폴더) 파일로 만든다. 여러 개면 트리 순서로 한 파일에 묶는다.",
      inputSchema: {
        type: "object",
        properties: {
          targets: { type: "array", items: { type: "string" }, description: "노트 ID(n_…)나 폴더 경로" },
          format: { type: "string", enum: FORMATS, description: "html · pdf · markdown" },
          output_path: { type: "string", description: "쓸 파일의 절대 경로(확장자는 형식에 맞춘다)" },
          include_toc: { type: "boolean", description: "목차를 넣는다(기본 false). HTML 은 왼쪽, PDF 는 첫 장, 마크다운은 맨 앞" },
          include_subfolders: { type: "boolean", description: "폴더를 줄 때 하위 폴더까지(기본 true)" },
          pdf_margin: { type: "string", enum: MARGINS, description: "PDF 여백(기본 normal)" },
        },
        required: ["targets", "format", "output_path"],
      },
      readOnly: false,
      run: async (args) => {
        const format = oneOf(requiredString(args, "format"), FORMATS, "format");
        let path = requiredString(args, "output_path");
        if (!isAbsolute(path)) throw new ToolError("output_path 는 절대 경로여야 합니다.");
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
        return [`내보냈습니다: ${report.path} (노트 ${report.noteCount}개, ${Math.round(report.bytes / 1024)}KB)`, ...report.warnings].join("\n");
      },
    },
    {
      name: "export_note_for_ai",
      title: "재가공 재료 받기",
      description:
        "노트를 PPT·Word 등 다른 문서로 만들 재료를 JSON 으로 준다: 제목 구조(outline), 의미 단위 블록(문단·목록·코드·표·다이어그램 Mermaid·수식 등), 이미지의 실제 파일 절대 경로(path).",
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
