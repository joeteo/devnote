import { Extension, textblockTypeInputRule, type Extensions } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import Blockquote from "@tiptap/extension-blockquote";
import Bold from "@tiptap/extension-bold";
import Code from "@tiptap/extension-code";
import CodeBlock from "@tiptap/extension-code-block";
import { ReactNodeViewRenderer } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Heading from "@tiptap/extension-heading";
import { Callout } from "./callout.js";
import { DetailsBlocks } from "./details.js";
import { CalloutView } from "./CalloutView.js";
import { CodeBlockView } from "./CodeBlockView.js";
import { CodeHighlight } from "./code-highlight.js";
import { DEFAULT_CODE_LANGUAGE, PLAIN_TEXT, resolveCodeLanguage } from "@shared/render/code-languages.js";
import { codePasteLanguage } from "./code-paste-language.js";
import { SlashCommand } from "./slash-command.js";
import { tableExtensions } from "./table.js";
import { NoteLinks, StoredLink } from "./link.js";
import { FileLinks, type FileLinkServices } from "./file-link.js";
import type { NoteLinkServices } from "./note-link-services.js";
import { NoteLinkSuggestion } from "./note-link-suggestion.js";
import { Figure, type ImportImage, type ImportedImage, type SceneImage } from "./figure.js";
import { FigureGroup } from "./figure-group.js";
import { Diagram } from "./diagram.js";
import { CaptionClipboard } from "./figure-caption.js";
import { Footnote } from "./footnote.js";
import { InlineAtomCaret } from "./inline-atom-caret.js";
import { MathBlock, MathInline } from "./math.js";
import { PageBreak } from "./page-break.js";
import { ColoredRule } from "./rule-color.js";
import { MarkdownClipboard } from "./markdown-clipboard.js";
import type { MarkdownResult } from "./markdown-export.js";
import { BLOCK_STYLES } from "./text-format.js";
import Highlight from "@tiptap/extension-highlight";
import Italic from "@tiptap/extension-italic";
import { BulletList, ListItem, ListKeymap, OrderedList, TaskItem, TaskList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import Strike from "@tiptap/extension-strike";
import Text from "@tiptap/extension-text";
import { TextStyle } from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { Dropcursor, Gapcursor, Placeholder, UndoRedo } from "@tiptap/extensions";
import { BoxBlocks } from "./box-blocks.js";
import { TaskShortcut } from "./task-shortcut.js";
import { ListJoinForward } from "./list-join.js";
import { ListStart } from "./list-start.js";
import { MarginDragSelection } from "./margin-drag-selection.js";
import { FindInNote } from "./find-in-note.js";
import { ScriptShortcuts, Subscript, Superscript } from "./script-marks.js";
import { HeadingIds } from "./heading-id.js";
import { HIGHLIGHT_COLORS } from "@shared/schema/index.js";
import { rgbToHex } from "./css-color.js";
import { editorText } from "./messages/index.js";

/**
 * 편집기 스키마. 설계서 4절 화이트리스트에서 M1 범위만 켠다.
 * StarterKit 을 쓰지 않는다. 여기 없는 요소는 붙여넣어도 편집기에 들어오지 않는다.
 */

/** style 문자열에서 속성 하나를 그대로 꺼낸다. 브라우저가 rgb() 로 바꾸기 전 원문을 쓴다. */
function styleValueOf(element: HTMLElement, property: string): string | null {
  const raw = element.getAttribute("style") ?? "";
  for (const declaration of raw.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator === -1) continue;
    if (declaration.slice(0, separator).trim().toLowerCase() !== property) continue;
    const value = declaration.slice(separator + 1).trim();
    return value === "" ? null : rgbToHex(value);
  }
  return null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textFormat: {
      /** null 이면 그 서식을 지운다. */
      setTextColor: (color: string | null) => ReturnType;
      setFontFamily: (family: string | null) => ReturnType;
      setFontSize: (size: string | null) => ReturnType;
    };
  }
}

/** span[style] 의 color · font-family · font-size. 저장 형식의 값을 손대지 않고 오간다. */
const TextFormat = Extension.create({
  name: "textFormat",

  addGlobalAttributes() {
    const styleAttribute = (property: string) => ({
      default: null,
      parseHTML: (element: HTMLElement) => styleValueOf(element, property),
      renderHTML: (attributes: Record<string, unknown>) => {
        const value = attributes[camelCase(property)];
        return typeof value === "string" ? { style: `${property}: ${value}` } : {};
      },
    });

    return [
      {
        types: ["textStyle"],
        attributes: {
          color: styleAttribute("color"),
          fontFamily: styleAttribute("font-family"),
          fontSize: styleAttribute("font-size"),
        },
      },
    ];
  },

  addCommands() {
    const setStyle =
      (attribute: string) =>
      (value: string | null) =>
      ({ chain }: { chain: () => import("@tiptap/core").ChainedCommands }) =>
        chain()
          .setMark("textStyle", { [attribute]: value })
          .removeEmptyTextStyle()
          .run();

    return {
      setTextColor: setStyle("color"),
      setFontFamily: setStyle("fontFamily"),
      setFontSize: setStyle("fontSize"),
    };
  },
});

function camelCase(property: string): string {
  return property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/** 인라인 코드. 코드 끝에서 → 는 커서를 두고 서식에서만 빠진다(이어 친 글은 일반 글). 엔진의 → 는 줄 끝에서만 되고 공백을 넣어 쓰지 않는다 */
const InlineCode = Code.extend({
  exitable: false,
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      ArrowRight: () => {
        const { state, view } = this.editor;
        const { selection } = state;
        if (!selection.empty) return false;
        const inCode = this.type.isInSet(state.storedMarks ?? selection.$from.marks()) !== undefined;
        const after = selection.$from.nodeAfter;
        if (!inCode || (after !== null && this.type.isInSet(after.marks) !== undefined)) return false;
        view.dispatch(state.tr.removeStoredMark(this.type));
        return true;
      },
    };
  },
});

/** mark[data-color]. 색 이름만 저장하고 실제 색은 CSS 가 정한다. */
const NamedHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: "yellow",
        parseHTML: (element: HTMLElement) => {
          const color = element.getAttribute("data-color");
          return color !== null && (HIGHLIGHT_COLORS as readonly string[]).includes(color) ? color : "yellow";
        },
        renderHTML: (attributes: Record<string, unknown>) => ({ "data-color": attributes["color"] }),
      },
    };
  },
}).configure({ multicolor: true });

export interface EditorExtensionOptions {
  readonly placeholder?: string;
  /** 화면이 있는 편집기에서만 켜는 것: `/` 블록 메뉴, 코드블록 머리줄, 코드 색. */
  readonly interactive?: boolean;
  /** 노트 링크 검색·열기·깨진 링크 표시. 화면이 있는 편집기만 넘긴다. */
  readonly noteLinks?: NoteLinkServices;
  /** 파일 링크 열기·있는지 표시·경로 붙여 넣기·끌어다 놓기. 화면이 있는 편집기만 넘긴다. */
  readonly fileLinks?: FileLinkServices;
  /** 각주 입력창을 연다. 화면이 있는 편집기만 넘긴다. */
  readonly editFootnote?: (pos: number) => void;
  /** 수식 입력창을 연다. 화면이 있는 편집기만 넘긴다. */
  readonly editMath?: (pos: number) => void;
  /** 붙여넣기·놓기·파일 고르기로 이미지를 넣는다. 화면이 있는 편집기만 넘긴다. */
  readonly importImage?: ImportImage;
  /** 빈 캔버스를 만든다. 화면이 있는 편집기만 넘긴다. */
  readonly createCanvas?: () => Promise<ImportedImage | null>;
  /** 이미지를 더블클릭하면 편집을 연다. 화면이 있는 편집기만 넘긴다. */
  readonly editImage?: (pos: number) => void;
  /** 이미지를 지난 장면으로 그린다. 버전 기록 미리보기만 넘긴다. */
  readonly sceneImage?: SceneImage;
  /** 다이어그램 편집 화면을 연다. 화면이 있는 편집기만 넘긴다. */
  readonly editDiagram?: (pos: number) => void;
  /** 다이어그램 종류 고르기 창을 연다. 화면이 있는 편집기만 넘긴다. */
  readonly pickDiagramKind?: () => void;
  /** Ctrl+Shift+C 결과를 받는다. 화면이 있는 편집기만 넘긴다. */
  readonly copyMarkdown?: (result: MarkdownResult) => void;
}

export type BlockAlignment = "center" | "right";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    blockAlign: {
      /** null 이면 왼쪽(기본). */
      setBlockAlign: (align: BlockAlignment | null) => ReturnType;
    };
  }
}

/**
 * 문단·제목 정렬. 저장 형식은 data-align(center|right), 왼쪽은 속성 없음. 목록 안 문단은 저장 형식에 자리가 없어 정렬하지 않는다.
 * 표 안에서는 칸을 정렬한다(칸의 data-align).
 */
const BlockAlign = Extension.create({
  name: "blockAlign",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          align: {
            default: null,
            parseHTML: (element) => {
              const value = element.getAttribute("data-align");
              return value === "center" || value === "right" ? value : null;
            },
            renderHTML: (attributes) => (attributes["align"] ? { "data-align": attributes["align"] as string } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setBlockAlign:
        (align) =>
        ({ commands, editor }) => {
          if (editor.isActive("table")) return commands.setCellAttribute("align", align);
          if (editor.isActive("listItem") || editor.isActive("taskItem")) return false;
          return ["paragraph", "heading"].map((type) => commands.updateAttributes(type, { align })).some(Boolean);
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      "Mod-Shift-l": () => this.editor.commands.setBlockAlign(null),
      "Mod-Shift-e": () => this.editor.commands.setBlockAlign("center"),
      "Mod-Shift-r": () => this.editor.commands.setBlockAlign("right"),
    };
  },
});

/**
 * 코드블록. 저장 형식 `<pre><code data-lang="c">` 를 그대로 읽고 쓴다.
 * 언어 이름은 흔한 다른 이름(js, sh)을 목록 이름으로 바꾸고, 모르는 이름은 그대로 둔다.
 */
const StoredCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      language: {
        // 새로 넣는 코드블록의 언어. 저장된 것은 parseHTML 이 읽은 값(없으면 일반 텍스트)이다
        default: DEFAULT_CODE_LANGUAGE,
        parseHTML: (element) => resolveCodeLanguage(element.querySelector("code")?.getAttribute("data-lang")),
        rendered: false,
      },
      lineNumbers: {
        default: false,
        parseHTML: (element) => element.hasAttribute("data-line-numbers"),
        rendered: false,
      },
    };
  },
  parseHTML() {
    return [{ tag: "pre", preserveWhitespace: "full" }];
  },
  renderHTML({ node }) {
    return ["pre", node.attrs["lineNumbers"] === true ? { "data-line-numbers": "" } : {}, ["code", { "data-lang": (node.attrs["language"] as string | null) ?? PLAIN_TEXT }, 0]];
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // 코드블록 안에서 언어 목록을 연다(L = Language). 찾기 칸에 몇 글자 치고 Enter
      "Mod-Alt-l": () => {
        const { $from } = this.editor.state.selection;
        if ($from.parent.type.name !== this.name) return false;
        const dom = this.editor.view.nodeDOM($from.before());
        const trigger = dom instanceof HTMLElement ? dom.querySelector<HTMLButtonElement>(".code-block-language") : null;
        trigger?.click();
        return trigger != null;
      },
    };
  },
  addInputRules() {
    return [
      textblockTypeInputRule({
        find: /^```([A-Za-z0-9+#.-]*)[\s\n]$/,
        type: this.type,
        getAttributes: (match) => ({ language: match[1] ? resolveCodeLanguage(match[1]) : DEFAULT_CODE_LANGUAGE }),
      }),
    ];
  },
  /** TipTap 의 VS Code 붙여넣기를 대신한다(언어 이름 바꾸기·빈 블록 감지) */
  addProseMirrorPlugins() {
    return [codePasteLanguage(this.type)];
  },
});

/** 단축키는 BlockStyleShortcuts 가 맡는다. */
const BlogHeading = Heading.extend({
  /** 마크다운처럼 `# ` 가 가장 큰 제목이다. `#` 하나 = 제목 1(h2), 둘 = 제목 2(h3), 셋 = 제목 3(h4). */
  addInputRules() {
    return [1, 2, 3].map((hashes) =>
      textblockTypeInputRule({
        find: new RegExp(`^(#{${hashes}})\\s$`),
        type: this.type,
        getAttributes: { level: hashes + 1 },
      }),
    );
  },
  addKeyboardShortcuts() {
    return {};
  },
});

/** 단축키는 BlockStyleShortcuts 가 맡는다. 기본 Ctrl+Alt+0 은 끈다. */
const BodyParagraph = Paragraph.extend({
  addKeyboardShortcuts() {
    return {};
  },
});

/**
 * 문단 스타일 단축키 Ctrl+Alt+1~4(제목 1·2·3·본문). 숫자 키는 자리로 받는다(event.code).
 * 한글 입력기가 켜져 있으면 key 가 "Process" 로 오기도 하고, Windows 의 Ctrl+Alt 는 AltGr 로 읽혀 keymap 이 건너뛴다.
 */
const BlockStyleShortcuts = Extension.create({
  name: "blockStyleShortcuts",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handleKeyDown(_view, event) {
            if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.shiftKey) return false;
            const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
            const style = digit === undefined ? undefined : BLOCK_STYLES[Number(digit) - 1];
            if (style === undefined) return false;
            if (style.level === null) editor.commands.setParagraph();
            else editor.commands.setHeading({ level: style.level });
            return true;
          },
        },
      }),
    ];
  },
});

export function editorExtensions(options: EditorExtensionOptions = {}): Extensions {
  return [
    Document,
    BodyParagraph,
    Text,
    HardBreak,
    BlogHeading.configure({ levels: [2, 3, 4] }),
    BlockStyleShortcuts,
    Bold,
    Italic,
    Underline,
    Strike,
    Superscript,
    Subscript,
    ScriptShortcuts,
    InlineCode,
    Blockquote,
    ColoredRule,
    PageBreak,
    NamedHighlight,
    TextStyle,
    TextFormat,
    BulletList,
    OrderedList,
    ListItem,
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: { checkboxLabel: (node, checked) => editorText().taskItemLabel(checked, node.textContent) },
    }),
    ListJoinForward,
    ListStart,
    ListKeymap,
    TaskShortcut,
    BlockAlign,
    HeadingIds,
    ...tableExtensions(options.interactive === true),
    UndoRedo,
    Dropcursor,
    Gapcursor,
    BoxBlocks,
    Placeholder.configure({ placeholder: options.placeholder ?? "" }),
    (options.interactive === true
      ? StoredCodeBlock.extend({ addNodeView: () => ReactNodeViewRenderer(CodeBlockView) })
      : StoredCodeBlock
    ).configure({ enableTabIndentation: true, tabSize: 4, defaultLanguage: DEFAULT_CODE_LANGUAGE }),
    options.interactive === true ? Callout.extend({ addNodeView: () => ReactNodeViewRenderer(CalloutView) }) : Callout,
    ...DetailsBlocks,
    // 파일 끌어다 놓기·경로 붙여 넣기·Ctrl+클릭을 그림 블록·노트 링크보다 먼저 본다
    ...(options.fileLinks === undefined ? [] : [FileLinks.configure({ services: options.fileLinks })]),
    StoredLink,
    Figure.configure({ importImage: options.importImage ?? null, createCanvas: options.createCanvas ?? null, onEdit: options.editImage ?? null, sceneImage: options.sceneImage ?? null }),
    FigureGroup,
    // 화면이 있으면 고칠 수 없는 편집기(버전 기록 미리보기)도 그림·수식·각주 번호를 그린다
    Diagram.configure({ onEdit: options.editDiagram ?? null, onPickKind: options.pickDiagramKind ?? null, drawn: options.interactive === true }),
    CaptionClipboard,
    Footnote.configure({ onEdit: options.editFootnote ?? null, drawn: options.interactive === true }),
    MathInline.configure({ onEdit: options.editMath ?? null, drawn: options.interactive === true }),
    MathBlock.configure({ onEdit: options.editMath ?? null, drawn: options.interactive === true }),
    InlineAtomCaret,
    MarkdownClipboard.configure({ onCopy: options.copyMarkdown ?? null }),
    ...(options.interactive === true ? [SlashCommand, CodeHighlight, MarginDragSelection, FindInNote] : []),
    ...(options.noteLinks === undefined
      ? []
      : [NoteLinks.configure({ services: options.noteLinks }), NoteLinkSuggestion.configure({ services: options.noteLinks })]),
  ];
}
