import { Extension, Mark } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

/**
 * 위첨자(sup)·아래첨자(sub). 둘은 함께 걸리지 않는다.
 * 각주 참조도 sup 이라(sup[data-fn]) 위첨자는 data-fn 이 없는 sup 만 읽는다.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    superscript: { toggleSuperscript: () => ReturnType };
    subscript: { toggleSubscript: () => ReturnType };
  }
}

export const Superscript = Mark.create({
  name: "superscript",
  excludes: "subscript",
  parseHTML() {
    return [{ tag: "sup", getAttrs: (element) => (element instanceof HTMLElement && element.hasAttribute("data-fn") ? false : null) }];
  },
  renderHTML() {
    return ["sup", 0];
  },
  addCommands() {
    return { toggleSuperscript: () => ({ commands }) => commands.toggleMark(this.name) };
  },
});

export const Subscript = Mark.create({
  name: "subscript",
  excludes: "superscript",
  parseHTML() {
    return [{ tag: "sub" }];
  },
  renderHTML() {
    return ["sub", 0];
  },
  addCommands() {
    return { toggleSubscript: () => ({ commands }) => commands.toggleMark(this.name) };
  },
});

/**
 * 단축키: Ctrl+Shift+. 위첨자, Ctrl+. 아래첨자(Ctrl+= 는 화면 확대다). 키는 자리(event.code)로 받는다.
 * 한글 입력기가 key 를 바꾸고, Shift 를 누르면 key 가 ">" 가 되기 때문이다.
 */
export const ScriptShortcuts = Extension.create({
  name: "scriptShortcuts",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handleKeyDown(_view, event) {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.code !== "Period") return false;
            if (event.shiftKey) editor.commands.toggleSuperscript();
            else editor.commands.toggleSubscript();
            return true;
          },
        },
      }),
    ];
  },
});
