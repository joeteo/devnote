import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { HighlighterCore } from "shiki/core";
import { codeHighlighter, codeTokens, isHighlightable, loadCodeLanguage } from "@shared/render/code-tokens.js";

const highlightKey = new PluginKey<DecorationSet>("codeHighlight");
let readyHighlighter: HighlighterCore | null = null;

function decorate(doc: ProseMirrorNode, request: (language: string) => void): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.name !== "codeBlock") return true;
    const language = (node.attrs["language"] as string | null) ?? "";
    const instance = readyHighlighter;
    if (instance === null || !instance.getLoadedLanguages().includes(language)) {
      request(language);
      return false;
    }
    let offset = position + 1;
    for (const line of codeTokens(instance, node.textContent, language)) {
      for (const token of line) {
        const end = offset + token.content.length;
        if (token.color !== undefined && token.content.trim() !== "") {
          decorations.push(Decoration.inline(offset, end, { style: "color: " + token.color }));
        }
        offset = end;
      }
      offset += 1; // 줄바꿈
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/** Shiki 로 코드블록에 색을 입힌다. 저장 형식에는 아무것도 남기지 않는 화면 장식이다. 내보내기도 같은 토큰을 쓴다(shared/render). */
export const CodeHighlight = Extension.create({
  name: "codeHighlight",

  addProseMirrorPlugins() {
    let view: EditorView | null = null;
    const request = (language: string): void => {
      if (!isHighlightable(language)) return;
      void loadCodeLanguage(language)
        .then(codeHighlighter)
        .then((instance) => {
          readyHighlighter = instance;
          if (view !== null && !view.isDestroyed) view.dispatch(view.state.tr.setMeta(highlightKey, "refresh"));
        });
    };

    return [
      new Plugin<DecorationSet>({
        key: highlightKey,
        state: {
          init: (_config, state) => decorate(state.doc, request),
          apply: (tr, previous) =>
            tr.docChanged || tr.getMeta(highlightKey) === "refresh" ? decorate(tr.doc, request) : previous,
        },
        props: { decorations: (state) => highlightKey.getState(state) },
        view: (editorView) => {
          view = editorView;
          return { destroy: () => (view = null) };
        },
      }),
    ];
  },
});
