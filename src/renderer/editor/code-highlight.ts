import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { createHighlighterCore, type HighlighterCore, type ThemedToken } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { CODE_LANGUAGES } from "./code-languages.js";

/** 편집기와 내보내기가 같은 테마를 쓴다. 코드블록은 라이트·다크 모두 어두운 바탕이다. */
export const CODE_THEME = "one-dark-pro";

let highlighter: Promise<HighlighterCore> | null = null;
const loading = new Map<string, Promise<void>>();

function getHighlighter(): Promise<HighlighterCore> {
  highlighter ??= createHighlighterCore({
    themes: [import("shiki/themes/one-dark-pro.mjs")],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  });
  return highlighter;
}

/** 그 언어 문법을 한 번만 불러온다. */
function ensureLanguage(id: string): Promise<void> {
  const known = loading.get(id);
  if (known !== undefined) return known;
  const load = CODE_LANGUAGES.find((candidate) => candidate.id === id)?.load;
  const pending =
    load === undefined
      ? Promise.resolve()
      : getHighlighter().then(async (instance) => {
          await instance.loadLanguage((await load()).default);
        });
  loading.set(id, pending);
  return pending;
}

/** 같은 코드를 다시 칠하지 않는다. 글자를 칠 때마다 문서 전체를 다시 훑기 때문이다. */
const tokenCache = new Map<string, ThemedToken[][]>();
const CACHE_LIMIT = 200;

function tokensOf(instance: HighlighterCore, code: string, language: string): ThemedToken[][] {
  const key = language + "|" + code;
  const cached = tokenCache.get(key);
  if (cached !== undefined) return cached;
  const tokens = instance.codeToTokensBase(code, { lang: language, theme: CODE_THEME });
  if (tokenCache.size >= CACHE_LIMIT) tokenCache.delete(tokenCache.keys().next().value as string);
  tokenCache.set(key, tokens);
  return tokens;
}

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
    for (const line of tokensOf(instance, node.textContent, language)) {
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

/** Shiki 로 코드블록에 색을 입힌다. 저장 형식에는 아무것도 남기지 않는 화면 장식이다. */
export const CodeHighlight = Extension.create({
  name: "codeHighlight",

  addProseMirrorPlugins() {
    let view: EditorView | null = null;
    const request = (language: string): void => {
      if (!CODE_LANGUAGES.some((candidate) => candidate.id === language && candidate.load !== undefined)) return;
      void ensureLanguage(language)
        .then(getHighlighter)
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
