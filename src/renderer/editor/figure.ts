import { Node, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { compositeUrl, onImageVersion } from "./asset-versions.js";
import { afterFigure, leaveCaptionBelow } from "./figure-caption.js";
import { restoreComposite } from "./composite-restore.js";
import { figureRatio } from "@shared/render/figure-ratio.js";
import { addResizeHandles, displayWidthOf, isResizeHandleEvent, setDisplayWidth } from "./figure-resize.js";
import { isImageFile } from "./image-file.js";
import { editorText } from "./messages/index.js";

/** 새 이미지 폴더에 넣은 결과. 실패하면 null(알림은 넘긴 쪽이 띄운다). */
export interface ImportedImage {
  readonly imageId: string;
  readonly width: number;
  readonly height: number;
}

export type ImportImage = (file: File) => Promise<ImportedImage | null>;

/** 이미지와 장면(scene.json 내용)을 받아 그 장면으로 그린 그림의 주소를 준다 */
export type SceneImage = (imageId: string, sceneKey: string) => Promise<string>;

/** 그림 위에 칠할 자리. 그림 크기에 대한 비율(0~1) */
export interface SceneMark {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface FigureOptions {
  /** 붙여넣기·놓기·파일 고르기로 이미지를 넣는다. 화면이 있는 편집기만 넘긴다. */
  readonly importImage: ImportImage | null;
  /** 빈 캔버스를 만든다. 화면이 있는 편집기만 넘긴다. */
  readonly createCanvas: (() => Promise<ImportedImage | null>) | null;
  /** 더블클릭하면 이미지 편집을 연다. 화면이 있는 편집기만 넘긴다. */
  readonly onEdit: ((pos: number) => void) | null;
  /** sceneKey 의 장면으로 그린 그림의 주소. 버전 기록 미리보기만 넘긴다. */
  readonly sceneImage: SceneImage | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    figure: {
      /** 파일 고르기 창을 열어 고른 이미지를 커서 자리에 넣는다. */
      pickImage: () => ReturnType;
      /** 빈 캔버스를 커서 자리에 넣고 이미지 편집을 연다. */
      insertCanvas: () => ReturnType;
    };
  }
}

function figureContent(image: ImportedImage) {
  return { type: "figure", attrs: { imageId: image.imageId, width: image.width, height: image.height } };
}

/** 파일을 차례로 넣어 커서 자리(또는 pos)에 이미지 블록으로 둔다. 넣지 못한 파일은 건너뛴다. */
async function insertImageFiles(editor: Editor, importImage: ImportImage, files: readonly File[], pos?: number): Promise<void> {
  const images: ImportedImage[] = [];
  for (const file of files) {
    const image = await importImage(file);
    if (image !== null) images.push(image);
  }
  placeImages(editor, images, pos);
}

/** 넣은 이미지들을 커서 자리(또는 pos)에 이미지 블록으로 두고 커서를 그 아래로 옮긴다. */
function placeImages(editor: Editor, images: readonly ImportedImage[], pos?: number): void {
  if (images.length === 0 || editor.isDestroyed) return;
  const content = images.map(figureContent);
  // 캡션 안에서 넣으면 캡션을 쪼개지 않고 그 이미지 아래에 둔다
  const { $from } = editor.state.selection;
  const at = pos ?? ($from.parent.type.name === "figure" ? afterFigure(editor.state.doc, $from.before()) : undefined);
  const chain = editor.chain().focus();
  const last = images[images.length - 1]?.imageId ?? "";
  (at === undefined ? chain.insertContent(content) : chain.insertContentAt(at, content)).command(({ tr }) => moveBelowFigure(tr, last)).run();
}

/** 이어 쓰거나 또 붙일 수 있게 커서를 방금 넣은 이미지 아래 빈 문단으로 옮긴다. ID 는 새로 받은 것이라 하나뿐이다. */
function moveBelowFigure(tr: Transaction, imageId: string): boolean {
  let after: number | null = null;
  tr.doc.descendants((node, nodePos) => {
    if (after !== null) return false;
    if (node.type.name === "figure" && node.attrs["imageId"] === imageId) after = afterFigure(tr.doc, nodePos);
    return true;
  });
  if (after === null) return false;
  const next = tr.doc.nodeAt(after);
  if (next === null || next.type.name !== "paragraph" || next.content.size > 0) {
    tr.insert(after, tr.doc.type.schema.nodes["paragraph"]!.create());
  }
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  return true;
}

/** 클립보드에 글 없이 이미지만 있으면 이미지로 넣는다. 웹에서 복사한 이미지는 &lt;img&gt; 만 든 HTML 이 함께 온다. */
function pastedImages(data: DataTransfer | null): File[] {
  if (data === null) return [];
  const files = Array.from(data.files).filter(isImageFile);
  if (files.length === 0) return [];
  const html = data.getData("text/html");
  const text = html === "" ? data.getData("text/plain") : new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
  return text.trim() === "" ? files : [];
}

function setImageSource(image: HTMLImageElement, node: ProseMirrorNode, sceneImage: SceneImage | null): void {
  const imageId = node.attrs["imageId"] as string;
  const sceneKey = node.attrs["sceneKey"] as string | null;
  const show = (source: string): void => {
    if (image.getAttribute("src") !== source) image.src = source;
  };
  if (sceneKey === null || sceneImage === null) show(compositeUrl(imageId));
  else void sceneImage(imageId, sceneKey).then(show, () => undefined);
  image.width = node.attrs["width"] as number;
  image.height = node.attrs["height"] as number;
}

function sceneMarkElement(mark: SceneMark): HTMLElement {
  const element = document.createElement("div");
  element.className = "figure-scene-mark";
  element.setAttribute("aria-hidden", "true");
  const percent = (value: number): string => `${value * 100}%`;
  Object.assign(element.style, { left: percent(mark.x), top: percent(mark.y), width: percent(mark.w), height: percent(mark.h) });
  return element;
}

/**
 * figure[data-img] > img + figcaption. 블록 내용이 곧 캡션이다.
 * 저장 형식의 img src 는 노트 위치에 따른 상대 경로라 main 이 저장할 때 다시 계산한다.
 * 편집기 화면은 devnote-asset 주소로 읽는다.
 */
export const Figure = Node.create<FigureOptions>({
  name: "figure",
  group: "block",
  content: "inline*",
  draggable: true,
  isolating: true,
  defining: true,

  addOptions() {
    return { importImage: null, createCanvas: null, onEdit: null, sceneImage: null };
  },

  addAttributes() {
    const imageSize = (name: "width" | "height") => ({
      default: null,
      parseHTML: (element: HTMLElement) => {
        const value = Number(element.querySelector("img")?.getAttribute(name));
        return Number.isInteger(value) && value > 0 ? value : null;
      },
      rendered: false,
    });
    return {
      imageId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-img"),
        renderHTML: (attributes: Record<string, unknown>) => ({ "data-img": attributes["imageId"] }),
      },
      width: imageSize("width"),
      height: imageSize("height"),
      // 이미지 편집의 판(image-edit-undo.ts). 노트 되돌리기에만 쓰고 저장하지 않는다
      sceneRevision: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const value = element.getAttribute("data-scene-revision");
          return value === null ? null : Number(value);
        },
        rendered: false,
      },
      // 버전 기록 미리보기가 그릴 장면(scene.json 내용). 비교도 이것으로 한다. 저장하지 않는다
      sceneKey: { default: null, parseHTML: () => null, rendered: false },
      // 버전 비교에서 바뀐 개체의 자리(SceneMark[]). 저장하지 않는다
      sceneMarks: { default: null, parseHTML: () => null, rendered: false },
      displayWidth: {
        default: null,
        parseHTML: (element: HTMLElement) => displayWidthOf(element.getAttribute("data-width")),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes["displayWidth"] === null ? {} : { "data-width": String(attributes["displayWidth"]) },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure[data-img]",
        contentElement: (dom: HTMLElement) => dom.querySelector("figcaption") ?? document.createElement("figcaption"),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const size = Object.fromEntries(
      (["width", "height"] as const).flatMap((name) => (node.attrs[name] === null ? [] : [[name, String(node.attrs[name])]])),
    );
    return ["figure", HTMLAttributes, ["img", { src: compositeUrl(node.attrs["imageId"] as string), ...size }], ["figcaption", 0]];
  },

  addNodeView() {
    const { sceneImage } = this.options;
    return ({ node: initial, getPos, editor }) => {
      let node = initial;
      const dom = document.createElement("figure");
      dom.setAttribute("data-img", node.attrs["imageId"] as string);
      // 이미지와 크기 손잡이를 담는 틀. 표시 폭은 이 틀에 준다
      const frame = document.createElement("div");
      frame.className = "figure-frame";
      frame.contentEditable = "false";
      const image = document.createElement("img");
      image.draggable = false;
      // 합성 결과가 지워졌으면 원본과 장면으로 다시 만든다
      image.addEventListener("error", () => void restoreComposite(node.attrs["imageId"] as string));
      image.alt = "";
      image.contentEditable = "false";
      const caption = document.createElement("figcaption");
      caption.dataset["placeholder"] = editorText().captionPlaceholder;
      frame.append(image, ...((node.attrs["sceneMarks"] as readonly SceneMark[] | null) ?? []).map(sceneMarkElement));
      dom.append(frame, caption);

      const commitWidth = (width: number | null): void => {
        const pos = getPos();
        if (pos === undefined || editor.isDestroyed || node.attrs["displayWidth"] === width) return;
        editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "displayWidth", width));
      };

      addResizeHandles({
        figure: dom,
        frame,
        originalWidth: () => (node.attrs["width"] as number | null) ?? image.naturalWidth,
        displayWidth: () => displayWidthOf(node.attrs["displayWidth"]),
        commit: commitWidth,
      });

      const refresh = (): void => {
        setImageSource(image, node, sceneImage);
        setDisplayWidth(dom, displayWidthOf(node.attrs["displayWidth"]));
        // 나란히 놓으면 이 비중으로 폭을 나눠 높이를 맞춘다. 혼자일 때는 쓰지 않는다
        const ratio = figureRatio(node.attrs["width"], node.attrs["height"]);
        if (ratio === null) dom.style.removeProperty("--figure-ratio");
        else dom.style.setProperty("--figure-ratio", ratio);
        dom.classList.toggle("has-caption", node.content.size > 0);
      };
      refresh();
      // 빈 캡션은 브라우저가 커서를 놓을 글자가 없어 근처 다른 자리(나란히 놓은 묶음이면 묶음 밖)에 놓는다. 캡션 첫 자리에 직접 놓는다
      caption.addEventListener("mousedown", (event) => {
        const pos = getPos();
        if (event.button !== 0 || node.content.size > 0 || pos === undefined || editor.isDestroyed) return;
        event.preventDefault();
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + 1)));
        editor.view.focus();
      });
      // 편집해 합성 결과가 바뀌면 다시 읽는다
      const stopWatching = onImageVersion((imageId) => {
        if (imageId === node.attrs["imageId"]) setImageSource(image, node, sceneImage);
      });
      return {
        dom,
        contentDOM: caption,
        destroy: stopWatching,
        update: (next) => {
          // 장면이 다르면 새로 그린다. 늦게 온 옛 장면의 그림이 새 그림을 덮지 않는다
          if (next.type !== node.type || next.attrs["sceneKey"] !== node.attrs["sceneKey"] || next.attrs["sceneMarks"] !== node.attrs["sceneMarks"]) return false;
          node = next;
          dom.setAttribute("data-img", node.attrs["imageId"] as string);
          refresh();
          return true;
        },
        ignoreMutation: (mutation) => !caption.contains(mutation.target),
        // 캡션 안 누르기는 편집기가 받지 않는다. 받으면 블록을 끌 수 있게 해(draggable) 끌기가 글 고르기가 되지 않는다
        stopEvent: (event) => isResizeHandleEvent(event) || (event.type === "mousedown" && event.target instanceof globalThis.Node && caption.contains(event.target)),
      };
    };
  },

  addCommands() {
    return {
      pickImage:
        () =>
        ({ editor }) => {
          const importImage = this.options.importImage;
          if (importImage === null) return false;
          const input = document.createElement("input");
          input.type = "file";
          input.accept = "image/*";
          input.multiple = true;
          input.addEventListener("change", () => {
            void insertImageFiles(editor, importImage, Array.from(input.files ?? []).filter(isImageFile));
          });
          input.click();
          return true;
        },
      insertCanvas:
        () =>
        ({ editor }) => {
          const createCanvas = this.options.createCanvas;
          if (createCanvas === null) return false;
          const onEdit = this.options.onEdit;
          void (async () => {
            const canvas = await createCanvas();
            if (canvas === null || editor.isDestroyed) return;
            placeImages(editor, [canvas]);
            let at: number | null = null;
            editor.state.doc.descendants((node, pos) => {
              if (node.type.name === "figure" && node.attrs["imageId"] === canvas.imageId) at = pos;
              return at === null;
            });
            if (at !== null) onEdit?.(at);
          })();
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    const inCaption = (): boolean => this.editor.state.selection.$from.parent.type.name === this.name;
    return {
      // 캡션에서 Enter: 이미지 아래에 새 문단
      Enter: () => {
        const { selection } = this.editor.state;
        if (selection instanceof NodeSelection && selection.node.type.name === this.name) {
          // 고른 이미지에서 Enter: 캡션 끝으로
          return this.editor.commands.setTextSelection(selection.from + selection.node.nodeSize - 1);
        }
        return leaveCaptionBelow(this.editor, this.name);
      },
      // 캡션 맨 앞 Backspace: 글을 앞 블록에 붙이지 않고 이미지를 고른다
      Backspace: () => {
        const { selection } = this.editor.state;
        if (!inCaption() || !selection.empty || selection.$from.parentOffset !== 0) return false;
        return this.editor.commands.setNodeSelection(selection.$from.before());
      },
    };
  },

  addProseMirrorPlugins() {
    const importImage = this.options.importImage;
    const onEdit = this.options.onEdit;
    const editor = this.editor;
    const name = this.name;
    return [
      new Plugin({
        props: {
          // 캡션에 커서가 든 이미지. 빈 캡션 자리를 보이게 한다.
          decorations: (state) => {
            const { $from } = state.selection;
            if ($from.parent.type.name !== name) return null;
            return DecorationSet.create(state.doc, [Decoration.node($from.before(), $from.after(), { class: "is-editing" })]);
          },
          handlePaste: (_view, event) => {
            if (importImage === null) return false;
            const files = pastedImages(event.clipboardData);
            if (files.length === 0) return false;
            void insertImageFiles(editor, importImage, files);
            return true;
          },
          handleDrop: (view, event, _slice, moved) => {
            if (importImage === null || moved) return false;
            const files = Array.from(event.dataTransfer?.files ?? []).filter(isImageFile);
            if (files.length === 0) return false;
            const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
            void insertImageFiles(editor, importImage, files, hit?.pos);
            return true;
          },
          // 이미지를 누르면 블록을 고른다. 캡션 안을 누르면 글 커서. 두 번 누르면 이미지 편집.
          // 두 번 누르기는 브라우저가 센 횟수(detail)로 본다. ProseMirror 는 자기 기준(0.5초 안·가까운 자리)으로 판정해
          // 크기 손잡이 끌기처럼 편집기가 보지 못한 동작 뒤의 한 번 누르기도 두 번 누르기로 본다
          handleDoubleClickOn: (view, _pos, node, nodePos, event) => {
            if (node.type.name !== name || !(event.target instanceof HTMLImageElement)) return false;
            if (event.detail < 2 || onEdit === null) {
              view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
              return true;
            }
            onEdit(nodePos);
            return true;
          },
          handleClickOn: (view, _pos, node, nodePos, event) => {
            if (node.type.name !== name || !(event.target instanceof HTMLImageElement)) return false;
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
            return true;
          },
        },
      }),
    ];
  },
});
