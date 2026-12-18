import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { app, dialog, type BrowserWindow } from "electron";
import { IMAGE_ID_PATTERN } from "@shared/schema/index.js";
import { absoluteFileOf, fileUrlOf, type ImageId } from "@shared/vault-model/index.js";
import {
  exportFileName,
  markdownAssetsFolder,
  type ExportDocumentRequest,
  type ExportFormat,
  type ExportReport,
  type MarkdownExportRequest,
} from "@shared/export.js";
import { assetFile, COMPOSITE_FILE, ORIGINAL_FILE, type TreeCategory, type VaultSession } from "@main/vault/index.js";
import { appSettings, updateAppSettings } from "@main/app-settings.js";
import type { ExportSources } from "./export-document.js";
import { encodeWithNativeImage } from "./native-image-encoder.js";
import { printHtmlToPdf } from "./export-pdf.js";
import { exportDocumentText } from "./messages/index.js";

const EXTENSIONS: Readonly<Record<ExportFormat, string>> = { html: "html", pdf: "pdf", markdown: "md" };

/** 저장 창의 파일 형식 이름 */
function fileTypeName(format: ExportFormat): string {
  const text = exportDocumentText();
  return format === "html" ? text.htmlFileType : format === "pdf" ? text.pdfFileType : text.markdownFileType;
}

function noteIdsOf(category: TreeCategory, into: Set<string>): Set<string> {
  for (const child of category.children) {
    if (child.kind === "note") into.add(child.id);
    else noteIdsOf(child, into);
  }
  return into;
}

/**
 * 내보내기(설계서 10절). 저장할 곳을 묻고, 단일 HTML·PDF·마크다운 파일을 쓴다.
 * 쓸 수 있는 경로는 이 서비스가 저장 창으로 받은 것뿐이다.
 */
export class ExportService {
  private readonly approved = new Set<string>();

  constructor(
    private readonly vault: VaultSession,
    private readonly windowOf: () => BrowserWindow | null,
  ) {}

  /** 저장 창. 시험(DEVNOTE_EXPORT_DIR)에서는 창 없이 그 폴더에 쓴다. 그만두면 null */
  async pickTarget(format: ExportFormat, title: string): Promise<string | null> {
    const text = exportDocumentText();
    const extension = EXTENSIONS[format];
    const fileName = `${exportFileName(title, text.defaultFileName)}.${extension}`;
    const testFolder = process.env["DEVNOTE_EXPORT_DIR"];
    let target: string | undefined;
    if (testFolder !== undefined) target = join(testFolder, fileName);
    else {
      const options = { title: text.saveDialogTitle, defaultPath: join(appSettings().exportFolder ?? app.getPath("desktop"), fileName), filters: [{ name: fileTypeName(format), extensions: [extension] }] };
      const window = this.windowOf();
      const picked = window === null ? await dialog.showSaveDialog(options) : await dialog.showSaveDialog(window, options);
      target = picked.canceled ? undefined : picked.filePath;
    }
    if (target === undefined || target === "") return null;
    if (extname(target) === "") target = `${target}.${extension}`;
    this.approved.add(target);
    if (testFolder === undefined) await updateAppSettings({ exportFolder: dirname(target) });
    return target;
  }

  /** 저장 창 없이 쓸 곳을 정한다. 창 없는 내보내기(MCP 가 맡긴 일)가 받은 경로를 쓴다 */
  approve(path: string): void {
    this.approved.add(path);
  }

  private claim(path: string): void {
    if (!this.approved.delete(path)) throw new Error(exportDocumentText().notChosenInSaveDialog);
  }

  async exportDocument(path: string, request: ExportDocumentRequest): Promise<ExportReport> {
    this.claim(path);
    const noteIds = noteIdsOf(await this.vault.tree(), new Set());
    const sources: ExportSources = {
      readNote: (note) => this.vault.readNote(note.categoryPath, note.fileName),
      noteExists: (noteId) => noteIds.has(noteId),
      fileUrl: (dataFile) => fileUrlOf(absoluteFileOf(dataFile, this.vault.layout.root)),
      readImage: (imageId) => this.readImage(imageId),
      encodeImage: encodeWithNativeImage,
      appearance: this.vault.config.appearance,
    };
    // 글꼴 줄이기·코드 색칠·수식 부품은 무거워 처음 내보낼 때 불러온다(설계서 12.2절)
    const { buildExportDocument } = await import("./export-document.js");
    const built = await buildExportDocument({ ...request, forPrint: request.format === "pdf" }, sources);
    await mkdir(dirname(path), { recursive: true });
    if (request.format === "html") await writeFile(path, built.html, "utf8");
    else await writeFile(path, await this.printWithPageNumbers(built.html, built.tocTargets, request));
    return { path, bytes: (await stat(path)).size, brokenLinks: built.brokenLinks, missingImages: built.missingImages };
  }

  /** 한 번 찍어 목차 항목이 놓인 쪽을 읽고, 목차 장에 번호를 채워 다시 찍는다 */
  private async printWithPageNumbers(html: string, tocTargets: readonly string[], request: ExportDocumentRequest): Promise<Uint8Array> {
    const first = await printHtmlToPdf(html, request.title, request.pdfMargin);
    if (tocTargets.length === 0) return first;
    const [{ destinationPages }, { fillTocPageNumbers }] = await Promise.all([import("./pdf-destinations.js"), import("./export-document.js")]);
    const pages = await destinationPages(first, tocTargets);
    return printHtmlToPdf(fillTocPageNumbers(html, pages), request.title, request.pdfMargin);
  }

  /** 마크다운 파일과, 그 옆 "<이름>.assets" 폴더에 이미지 */
  async exportMarkdown(path: string, request: MarkdownExportRequest): Promise<ExportReport> {
    this.claim(path);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, request.markdown, "utf8");
    let missing = 0;
    const imageIds = [...new Set(request.imageIds)];
    // 다이어그램 그림 이름은 렌더러가 다이어그램 ID 로 짓는다. 폴더 밖으로 나가는 이름은 쓰지 않는다
    const diagramSvgs = Object.entries(request.diagramSvgs).filter(([name]) => /^[\w-]+\.svg$/.test(name));
    if (imageIds.length > 0 || diagramSvgs.length > 0) {
      const folder = join(dirname(path), markdownAssetsFolder(basename(path, extname(path))));
      await mkdir(folder, { recursive: true });
      for (const imageId of imageIds) {
        const source = await this.imageFile(imageId);
        if (source === null) missing += 1;
        else await copyFile(source, join(folder, `${imageId}.png`));
      }
      for (const [name, svg] of diagramSvgs) await writeFile(join(folder, name), svg, "utf8");
    }
    return { path, bytes: (await stat(path)).size, brokenLinks: 0, missingImages: missing };
  }

  /** 합성 결과(composite.png), 없으면 원본 */
  private async imageFile(imageId: string): Promise<string | null> {
    if (!IMAGE_ID_PATTERN.test(imageId)) return null;
    for (const name of [COMPOSITE_FILE, ORIGINAL_FILE] as const) {
      const file = assetFile(this.vault.layout, imageId as ImageId, name);
      if (await stat(file).then(() => true, () => false)) return file;
    }
    return null;
  }

  private async readImage(imageId: string): Promise<Uint8Array | null> {
    const file = await this.imageFile(imageId);
    return file === null ? null : readFile(file);
  }
}
