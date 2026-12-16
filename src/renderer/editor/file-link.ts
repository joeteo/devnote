import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { fileLinkHref, fileNameOf, filePathFromInput } from "@shared/vault-model/index.js";
import { fileLinkFromPath, fileLinkState, inspectFileLinks, loadVaultRoot, onFileLinkStates } from "./file-link-status.js";
import { isImageFile } from "./image-file.js";
import { opensLink } from "./link.js";

/** 편집기가 바깥에 맡기는 파일 링크 일. NoteEditor 가 만들어 넘긴다 */
export interface FileLinkServices {
  /** Ctrl+클릭. 바로 열거나 확인 창을 띄운다 */
  open(dataFile: string): void;
}

const fileLinkStateKey = new PluginKey<DecorationSet>("fileLinkState");

/** 텍스트의 파일 링크 data-file. 없으면 null */
function fileOf(node: ProseMirrorNode): string | null {
  const file = node.marks.find((mark) => mark.type.name === "link")?.attrs["file"];
  return typeof file === "string" ? file : null;
}

export function fileLinksIn(doc: ProseMirrorNode): string[] {
  const files: string[] = [];
  doc.descendants((node) => {
    const file = node.isText ? fileOf(node) : null;
    if (file !== null) files.push(file);
  });
  return files;
}

/** 링크마다 첫 글자 조각에 아이콘 자리(file-link-first), 없는 파일은 취소선(broken) */
function fileLinkDecorations(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  let previousEnd = -1;
  let previousFile: string | null = null;
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const file = fileOf(node);
    if (file === null) return;
    const state = fileLinkState(file);
    const first = !(previousEnd === pos && previousFile === file);
    const classes = ["file-link", first ? "file-link-first" : "", state === "folder" ? "folder" : "", state === "missing" ? "broken" : ""];
    decorations.push(Decoration.inline(pos, pos + node.nodeSize, { class: classes.filter((name) => name !== "").join(" ") }));
    previousEnd = pos + node.nodeSize;
    previousFile = file;
  });
  return DecorationSet.create(doc, decorations);
}

/** 놓은 자리에 경로마다 이름 글자의 파일 링크를 넣는다. 여럿이면 줄을 바꿔 하나씩 */
async function insertFileLinks(editor: Editor, paths: readonly string[], at: number | undefined): Promise<void> {
  const links = await Promise.all(paths.map(async (path) => ({ path, file: await fileLinkFromPath(path) })));
  if (editor.isDestroyed) return;
  const content = links.flatMap(({ path, file }, index) => [
    ...(index === 0 ? [] : [{ type: "hardBreak" }]),
    { type: "text", text: fileNameOf(path), marks: [{ type: "link", attrs: { href: fileLinkHref(file, ""), file } }] },
  ]);
  const position = at === undefined ? editor.state.selection.from : Math.min(at, editor.state.doc.content.size);
  editor.chain().focus().insertContentAt(position, content).run();
}

/** 골라 둔 글자에 파일 링크를 건다. 그 사이 본문이 바뀌었으면 그만둔다 */
async function linkSelection(editor: Editor, path: string, from: number, to: number, doc: ProseMirrorNode): Promise<void> {
  const file = await fileLinkFromPath(path);
  if (editor.isDestroyed || editor.state.doc !== doc) return;
  editor.chain().focus().setTextSelection({ from, to }).setLink({ href: fileLinkHref(file, ""), file } as { href: string }).run();
}

export interface FileLinkOptions {
  readonly services: FileLinkServices | null;
}

/** 파일 링크의 화면 동작(설계서 9절): 아이콘·없는 파일 취소선, Ctrl+클릭으로 열기, 경로 붙여 넣기, 끌어다 놓기 */
export const FileLinks = Extension.create<FileLinkOptions>({
  name: "fileLinks",

  addOptions() {
    return { services: null };
  },

  addProseMirrorPlugins() {
    const services = this.options.services;
    const editor = this.editor;
    return [
      new Plugin<DecorationSet>({
        key: fileLinkStateKey,
        state: {
          init: (_, state) => fileLinkDecorations(state.doc),
          apply: (tr, previous) => (tr.docChanged || tr.getMeta(fileLinkStateKey) !== undefined ? fileLinkDecorations(tr.doc) : previous),
        },
        view: (view) => {
          const inspectAll = (): void => {
            void inspectFileLinks(fileLinksIn(view.state.doc)).catch(() => undefined);
          };
          const redraw = (): void => {
            if (!editor.isDestroyed) view.dispatch(view.state.tr.setMeta(fileLinkStateKey, "refresh"));
          };
          const stop = onFileLinkStates(redraw);
          void loadVaultRoot().catch(() => undefined);
          inspectAll();
          window.addEventListener("focus", inspectAll);
          return {
            update: (current, previousState) => {
              if (current.state.doc === previousState.doc) return;
              const unseen = fileLinksIn(current.state.doc).filter((file) => fileLinkState(file) === undefined);
              if (unseen.length > 0) void inspectFileLinks(unseen).catch(() => undefined);
            },
            destroy: () => {
              stop();
              window.removeEventListener("focus", inspectAll);
            },
          };
        },
        props: {
          decorations: (state) => fileLinkStateKey.getState(state),
          handleClick: (_view, _pos, event) => {
            if (services === null || !opensLink(event)) return false;
            const file = (event.target as Element | null)?.closest("a[data-file]")?.getAttribute("data-file");
            if (file === null || file === undefined) return false;
            services.open(file);
            return true;
          },
          // 글자를 골라 두고 경로를 붙이면 그 글자에 파일 링크. 고른 글자가 없으면 글자로 붙는다
          handlePaste: (view, event) => {
            if (!editor.isEditable || view.state.selection.empty || (event.clipboardData?.files.length ?? 0) > 0) return false;
            const path = filePathFromInput(event.clipboardData?.getData("text/plain") ?? "");
            if (path === null) return false;
            const { from, to } = view.state.selection;
            void linkSelection(editor, path, from, to, view.state.doc);
            return true;
          },
          // 그림 파일은 그림 블록이 가져가고, 그 밖의 파일·폴더는 이름 글자의 파일 링크로 넣는다
          handleDrop: (view, event, _slice, moved) => {
            if (moved || !editor.isEditable) return false;
            const files = Array.from(event.dataTransfer?.files ?? []);
            const paths = files.filter((file) => !isImageFile(file)).map((file) => window.devnote.files.pathOf(file)).filter((path) => path !== "");
            if (paths.length === 0) return false;
            const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
            void insertFileLinks(editor, paths, hit?.pos);
            return files.every((file) => !isImageFile(file));
          },
        },
      }),
    ];
  },
});
