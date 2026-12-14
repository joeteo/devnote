import type { Fragment, Mark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import { fileUrlOf, isAbsoluteFilePath, parseNoteLink } from "@shared/vault-model/index.js";
import { editorText } from "./messages/index.js";

/**
 * 편집기 내용 → 마크다운(GFM). 깃허브 이슈·PR·슬랙에 붙이는 출구라서 일부러 충실도를 낮춘다.
 * 글자색·글꼴·크기·형광 색·밑줄·정렬 같은 겉모양은 말없이 버린다(마크다운을 고른 순간 당연하다).
 * 내용이나 구조가 바뀌는 것만 losses 로 알린다(설계서 10.3).
 */

export interface MarkdownResult {
  readonly markdown: string;
  /** 사람이 읽을 손실 이름(화면 언어). 중복 없이 처음 나온 순서 */
  readonly losses: readonly string[];
  /** 본문에 든 이미지 ID. 파일 내보내기가 이미지를 함께 복사한다 */
  readonly imageIds: readonly string[];
}

/** HTML 태그 안에 넣는 글자. 마크다운 이스케이프는 태그 안에서 풀리지 않는다 */
function escapeHtmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** GitHub 경고 문법. 요약은 GitHub 에 없어 Obsidian 의 ABSTRACT 로 쓴다. */
const GITHUB_ALERT: Readonly<Record<string, string>> = {
  info: "NOTE",
  summary: "ABSTRACT",
  tip: "TIP",
  important: "IMPORTANT",
  warn: "WARNING",
  danger: "CAUTION",
};

export interface MarkdownOptions {
  /** 이미지 파일 경로. 주면 이미지가 파일로 함께 가므로 손실이 아니다(파일 내보내기). 없으면 Vault 안 경로를 적고 손실로 알린다(클립보드) */
  readonly imagePath?: (imageId: string) => string;
  /** 제목 단계를 이만큼 내린다. 파일 내보내기는 노트 제목이 # 이라 1 */
  readonly headingOffset?: number;
  /** 각주 이름 앞머리. 여러 노트를 한 파일에 이을 때 번호가 겹치지 않게 */
  readonly footnotePrefix?: string;
  /** 파일 링크(data-file)의 주소. 없으면 절대 경로는 file:// 주소, Vault 안 경로는 그대로 적는다 */
  readonly fileUrl?: (dataFile: string) => string;
}

function defaultFileUrl(dataFile: string): string {
  return isAbsoluteFilePath(dataFile) ? fileUrlOf(dataFile) : encodeURI(dataFile);
}

class Writer {
  readonly losses = new Set<string>();
  readonly footnotes: string[] = [];
  readonly imageIds: string[] = [];

  constructor(private readonly options: MarkdownOptions) {}

  lose(name: string): void {
    this.losses.add(name);
  }

  inline(parent: ProseMirrorNode | Fragment): string {
    let out = "";
    parent.forEach((child) => {
      out += this.inlineNode(child);
    });
    return out;
  }

  private inlineNode(node: ProseMirrorNode): string {
    switch (node.type.name) {
      case "text":
        return this.marked(node.text ?? "", node.marks);
      case "hardBreak":
        return "  \n";
      case "mathInline":
        return `$${node.attrs["latex"] as string}$`;
      case "footnote": {
        this.footnotes.push(footnoteMarkdown(node.attrs["content"] as string, this.options.fileUrl ?? defaultFileUrl));
        return `[^${this.options.footnotePrefix ?? ""}${this.footnotes.length}]`;
      }
      default:
        return node.textContent;
    }
  }

  private marked(text: string, marks: readonly Mark[]): string {
    const code = marks.some((mark) => mark.type.name === "code");
    let out = code ? `\`${text}\`` : escapeInline(text);
    for (const mark of marks) {
      switch (mark.type.name) {
        case "bold":
          out = `**${out}**`;
          break;
        case "italic":
          out = `*${out}*`;
          break;
        case "strike":
          out = `~~${out}~~`;
          break;
        case "highlight":
          out = `==${out}==`;
          break;
        // 마크다운에 문법이 없어 GitHub 등이 보여 주는 HTML 태그로 둔다
        case "superscript":
          out = `<sup>${out}</sup>`;
          break;
        case "subscript":
          out = `<sub>${out}</sub>`;
          break;
        case "link": {
          const href = mark.attrs["href"] as string;
          const dataFile = mark.attrs["file"];
          if (typeof dataFile === "string") out = `[${out}](${(this.options.fileUrl ?? defaultFileUrl)(dataFile)})`;
          else if (parseNoteLink(href) === null) out = `[${out}](${href})`;
          else this.lose(editorText().lostNoteLinks);
          break;
        }
        default:
          break;
      }
    }
    return out;
  }

  blocks(parent: ProseMirrorNode | Fragment, tight = false): string {
    const parts: string[] = [];
    parent.forEach((child) => parts.push(this.block(child)));
    return parts.filter((part) => part !== "").join(tight ? "\n" : "\n\n");
  }

  private block(node: ProseMirrorNode): string {
    switch (node.type.name) {
      case "paragraph":
        return this.inline(node);
      // 마크다운에는 페이지가 없다
      case "pageBreak":
        return "";
      case "heading":
        return `${"#".repeat((node.attrs["level"] as number) - 1 + (this.options.headingOffset ?? 0))} ${this.inline(node)}`;
      case "blockquote":
        return quote(this.blocks(node));
      case "callout": {
        const kind = node.attrs["kind"] as string;
        return quote(`[!${GITHUB_ALERT[kind] ?? "NOTE"}]\n${this.blocks(node)}`);
      }
      // GitHub·Obsidian 이 접어서 보인다. 빈 줄이 있어야 안쪽 마크다운을 읽는다
      case "details": {
        const summary = node.firstChild?.textContent ?? "";
        const content = node.lastChild;
        return `<details>\n<summary>${escapeHtmlText(summary)}</summary>\n\n${content === null ? "" : this.blocks(content)}\n\n</details>`;
      }
      case "codeBlock": {
        const language = node.attrs["language"] as string;
        const fence = node.textContent.includes("```") ? "~~~" : "```";
        return `${fence}${language === "text" ? "" : language}\n${node.textContent}\n${fence}`;
      }
      case "horizontalRule":
        return "---";
      case "mathBlock":
        return `$$\n${node.attrs["latex"] as string}\n$$`;
      case "bulletList":
      case "orderedList":
      case "taskList":
        return this.list(node);
      case "table":
        return this.table(node);
      case "figureGroup":
        this.lose(editorText().lostImageLayout);
        return this.blocks(node);
      case "diagram": {
        const source = node.attrs["source"] as string;
        const fence = source.includes("```") ? "~~~" : "```";
        const caption = this.inline(node);
        return `${fence}mermaid\n${source}\n${fence}${caption === "" ? "" : `\n\n${caption}`}`;
      }
      case "figure": {
        const imageId = node.attrs["imageId"] as string;
        this.imageIds.push(imageId);
        const imagePath = this.options.imagePath;
        if (imagePath === undefined) this.lose(editorText().lostImages);
        const path = imagePath === undefined ? `assets/${imageId}/composite.png` : imagePath(imageId);
        return `![${escapeInline(node.textContent)}](${/[\s()]/.test(path) ? `<${path}>` : path})`;
      }
      default:
        return this.inline(node);
    }
  }

  private list(list: ProseMirrorNode): string {
    const ordered = list.type.name === "orderedList";
    const task = list.type.name === "taskList";
    const lines: string[] = [];
    const start = ordered ? (list.attrs["start"] as number) : 1;
    list.forEach((item, _, index) => {
      const marker = ordered ? `${start + index}.` : task ? `- [${item.attrs["checked"] === true ? "x" : " "}]` : "-";
      const body = this.blocks(item, true);
      const indent = " ".repeat((ordered ? `${start + index}.` : "-").length + 1);
      lines.push(`${marker} ${body.split("\n").join(`\n${indent}`)}`);
    });
    return lines.join("\n");
  }

  /** 병합한 칸은 엑셀의 병합 해제처럼 첫 칸에만 값을 두고 나머지 칸은 비운다 */
  private table(table: ProseMirrorNode): string {
    const rows: string[][] = [];
    /** 위 줄의 세로 병합이 차지한 자리. rows 와 같은 줄 번호 */
    const taken: Set<number>[] = [];
    table.forEach((row, _, rowIndex) => {
      const cells: string[] = [];
      rows[rowIndex] = cells;
      const occupied = (taken[rowIndex] ??= new Set());
      let column = 0;
      const skipTaken = (): void => {
        while (occupied.has(column)) cells[column++] = "";
      };
      row.forEach((cell) => {
        const colspan = Math.max(1, cell.attrs["colspan"] as number);
        const rowspan = Math.max(1, cell.attrs["rowspan"] as number);
        if (colspan > 1 || rowspan > 1) this.lose(editorText().lostMergedCells);
        skipTaken();
        cells[column] = this.blocks(cell, true).replace(/\n/g, "<br>").replace(/\|/g, "\\|");
        for (let extra = 1; extra < colspan; extra += 1) cells[column + extra] = "";
        for (let below = 1; below < rowspan; below += 1) {
          const marks = (taken[rowIndex + below] ??= new Set());
          for (let offset = 0; offset < colspan; offset += 1) marks.add(column + offset);
        }
        column += colspan;
      });
      skipTaken();
    });
    const width = Math.max(...rows.map((row) => row.length));
    const line = (cells: readonly string[]): string => `| ${[...cells, ...Array(width - cells.length).fill("")].join(" | ")} |`;
    const [head, ...body] = rows;
    return [line(head ?? []), line(Array(width).fill("---")), ...body.map(line)].join("\n");
  }
}

/** 각주 내용(저장 HTML 의 인라인) → 마크다운 한 줄. 굵게·기울임·취소선·코드·바깥 링크·형광은 살린다 */
function footnoteMarkdown(content: string, fileUrl: (dataFile: string) => string): string {
  const holder = document.createElement("template");
  holder.innerHTML = content;
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeInline(node.textContent ?? "");
    if (!(node instanceof Element)) return "";
    if (node.tagName === "BR") return " ";
    if (node.tagName === "CODE") return "`" + (node.textContent ?? "") + "`";
    const inner = Array.from(node.childNodes).map(walk).join("");
    switch (node.tagName) {
      case "STRONG":
      case "B":
        return `**${inner}**`;
      case "EM":
      case "I":
        return `*${inner}*`;
      case "S":
        return `~~${inner}~~`;
      case "MARK":
        return `==${inner}==`;
      case "A": {
        const dataFile = node.getAttribute("data-file");
        if (dataFile !== null) return `[${inner}](${fileUrl(dataFile)})`;
        const href = node.getAttribute("href") ?? "";
        return href === "" || parseNoteLink(href) !== null ? inner : `[${inner}](${href})`;
      }
      default:
        return inner;
    }
  };
  return Array.from(holder.content.childNodes).map(walk).join("").replace(/\s+/g, " ").trim();
}

function quote(text: string): string {
  return text
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");
}

/** 마크다운 문법 글자가 글로 쓰였으면 그대로 보이게 막는다. */
function escapeInline(text: string): string {
  return text.replace(/([\\*_`[\]])/g, "\\$1");
}

export function toMarkdown(content: Fragment, options: MarkdownOptions = {}): MarkdownResult {
  const writer = new Writer(options);
  let markdown = writer.blocks(content);
  if (writer.footnotes.length > 0) {
    markdown += `\n\n${writer.footnotes.map((text, index) => `[^${options.footnotePrefix ?? ""}${index + 1}]: ${text}`).join("\n")}`;
  }
  return { markdown: markdown.trim(), losses: [...writer.losses], imageIds: [...new Set(writer.imageIds)] };
}
