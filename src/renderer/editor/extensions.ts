import { Extension, textblockTypeInputRule, type Extensions } from "@tiptap/core";
import Blockquote from "@tiptap/extension-blockquote";
import Bold from "@tiptap/extension-bold";
import Code from "@tiptap/extension-code";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Heading from "@tiptap/extension-heading";
import HorizontalRule from "@tiptap/extension-horizontal-rule";
import { SlashCommand } from "./slash-command.js";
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
import { HIGHLIGHT_COLORS } from "@shared/schema/index.js";
import { rgbToHex } from "./css-color.js";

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
  /** `/` 블록 메뉴. 화면이 있는 편집기에서만 켠다. */
  readonly slashMenu?: boolean;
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

/** 문단·제목 정렬. 저장 형식은 data-align(center|right), 왼쪽은 속성 없음. 목록 안 문단은 저장 형식에 자리가 없어 정렬하지 않는다. */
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

/** 단축키를 보이는 이름에 맞춘다. 제목 1(h2) = Ctrl+Alt+1. 본문은 Paragraph 기본값 Ctrl+Alt+0. */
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
    return Object.fromEntries(
      BLOCK_STYLES.flatMap((style, index) =>
        style.level === null
          ? []
          : [[`Mod-Alt-${index + 1}`, () => this.editor.commands.toggleHeading({ level: style.level as 2 | 3 | 4 })]],
      ),
    );
  },
});

export function editorExtensions(options: EditorExtensionOptions = {}): Extensions {
  return [
    Document,
    Paragraph,
    Text,
    HardBreak,
    BlogHeading.configure({ levels: [2, 3, 4] }),
    Bold,
    Italic,
    Underline,
    Strike,
    Code,
    Blockquote,
    HorizontalRule,
    NamedHighlight,
    TextStyle,
    TextFormat,
    BulletList,
    OrderedList,
    ListItem,
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: { checkboxLabel: (node, checked) => `${checked ? "완료" : "할 일"}: ${node.textContent}` },
    }),
    ListKeymap,
    BlockAlign,
    UndoRedo,
    Dropcursor,
    Gapcursor,
    Placeholder.configure({ placeholder: options.placeholder ?? "" }),
    ...(options.slashMenu === true ? [SlashCommand] : []),
  ];
}
