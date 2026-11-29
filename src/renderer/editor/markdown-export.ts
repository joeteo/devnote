import type { Fragment, Mark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import { parseNoteLink } from "@shared/vault-model/index.js";
import { footnoteText } from "./footnote.js";

/**
 * 편집기 내용 → 마크다운(GFM). 깃허브 이슈·PR·슬랙에 붙이는 출구라서 일부러 충실도를 낮춘다.
 * 담지 못한 것은 losses 로 알린다. 조용히 버리지 않는다(설계서 10.3).
 */

export interface MarkdownResult {
  readonly markdown: string;
  /** 사람이 읽을 손실 이름. 중복 없이 처음 나온 순서 */
  readonly losses: readonly string[];
  /** 본문에 든 이미지 ID. 파일 내보내기가 이미지를 함께 복사한다 */
  readonly imageIds: readonly string[];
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
        this.footnotes.push(footnoteText(node.attrs["content"] as string));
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
          if (mark.attrs["color"] !== "yellow") this.lose("형광 색 구분");
          out = `==${out}==`;
          break;
        case "underline":
          this.lose("밑줄");
          break;
        case "textStyle":
          if (mark.attrs["color"] || mark.attrs["fontFamily"] || mark.attrs["fontSize"]) this.lose("글자색·글꼴·크기");
          break;
        case "link": {
          const href = mark.attrs["href"] as string;
          if (parseNoteLink(href) === null) out = `[${out}](${href})`;
          else this.lose("노트 링크");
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
        if (node.attrs["align"]) this.lose("정렬");
        return this.inline(node);
      case "heading":
        if (node.attrs["align"]) this.lose("정렬");
        return `${"#".repeat((node.attrs["level"] as number) - 1 + (this.options.headingOffset ?? 0))} ${this.inline(node)}`;
      case "blockquote":
        return quote(this.blocks(node));
      case "callout": {
        const kind = node.attrs["kind"] as string;
        return quote(`[!${GITHUB_ALERT[kind] ?? "NOTE"}]\n${this.blocks(node)}`);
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
        this.lose("이미지 나란히 배치");
        return this.blocks(node);
      case "figure": {
        const imageId = node.attrs["imageId"] as string;
        this.imageIds.push(imageId);
        const imagePath = this.options.imagePath;
        if (imagePath === undefined) this.lose("이미지");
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
    list.forEach((item, _, index) => {
      const marker = ordered ? `${index + 1}.` : task ? `- [${item.attrs["checked"] === true ? "x" : " "}]` : "-";
      const body = this.blocks(item, true);
      const indent = " ".repeat((ordered ? `${index + 1}.` : "-").length + 1);
      lines.push(`${marker} ${body.split("\n").join(`\n${indent}`)}`);
    });
    return lines.join("\n");
  }

  private table(table: ProseMirrorNode): string {
    const rows: string[][] = [];
    table.forEach((row) => {
      const cells: string[] = [];
      row.forEach((cell) => {
        if ((cell.attrs["colspan"] as number) > 1 || (cell.attrs["rowspan"] as number) > 1) this.lose("병합한 셀");
        if (cell.attrs["background"]) this.lose("셀 배경색");
        if (cell.attrs["align"]) this.lose("셀 정렬");
        const text = this.blocks(cell, true).replace(/\n/g, "<br>").replace(/\|/g, "\\|");
        cells.push(text);
        for (let extra = 1; extra < (cell.attrs["colspan"] as number); extra += 1) cells.push("");
      });
      rows.push(cells);
    });
    const width = Math.max(...rows.map((row) => row.length));
    const line = (cells: readonly string[]): string => `| ${[...cells, ...Array(width - cells.length).fill("")].join(" | ")} |`;
    const [head, ...body] = rows;
    return [line(head ?? []), line(Array(width).fill("---")), ...body.map(line)].join("\n");
  }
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
