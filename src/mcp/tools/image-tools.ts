import { readFile } from "node:fs/promises";
import { assetFile, COMPOSITE_FILE, ORIGINAL_FILE, pngSize, type TreeNote } from "@main/vault/index.js";
import { NOTE_WIDTH, noteWidthOf } from "@shared/render/note-width.js";
import { IMAGE_ID_PATTERN, readDocumentMeta } from "@shared/schema/index.js";
import { CANVAS_MAX, type Scene } from "@shared/scene/index.js";
import { markViews, markViewsOfV1 } from "@shared/scene/mark-views.js";
import { viewsInNotePx } from "@shared/scene/mark-units.js";
import { MarkProblems, readCrop, readMarks, readOrder, readPatch, readTarget, type MarkEdits } from "@shared/scene/marks.js";
import type { ImageId } from "@shared/vault-model/index.js";
import { pictureFileProblems } from "../picture-files.js";
import { saveNoteFile } from "../note-writer.js";
import { ToolError, type ToolSpec } from "../protocol.js";
import { NOTE_ID_SCHEMA, writing, type ToolContext } from "../tool-context.js";
import { requiredString } from "../tool-args.js";
import { countOf } from "../counts.js";
import type { OpenedVault } from "../vault-access.js";
import { describeNote, loadTree, pastedId, requireNote, type VaultTree } from "../vault-notes.js";
import { imageFileOf, isHiddenImage, notesContaining } from "./read-tools.js";

/** 그림 표시 읽기·고치기(설계서 11.4절). 고친 표시는 앱 이미지 편집기에서 이어서 고칠 수 있다 */

const IMAGE_SCHEMA = { type: "string", description: "Image ID (starts with img_)" } as const;

function imageIdOf(raw: string): ImageId {
  const id = pastedId(raw, "img");
  if (!IMAGE_ID_PATTERN.test(id)) throw new ToolError(`Not an image ID: ${raw}. Image IDs start with img_; find them in read_note (figure data-img).`);
  return id as ImageId;
}

/** 표시마다 JSON 한 줄 */
function markLinesOf(scene: Scene, noteWidth: number): string[] {
  return viewsInNotePx(scene.version === 2 ? markViews(scene.elements) : markViewsOfV1(scene), scene.base, noteWidth).map((view) => JSON.stringify(view));
}

/** 표시 전체 목록 */
function allMarks(scene: Scene, noteWidth: number): string[] {
  const lines = markLinesOf(scene, noteWidth);
  return lines.length === 0 ? ["Marks: none"] : [`Marks (${lines.length}):`, ...lines];
}

/** 고친 뒤 달라진 표시만. 나머지는 AI 가 이미 안다 */
function changedMarks(before: Scene, after: Scene, noteWidth: number): string[] {
  const known = new Set(markLinesOf(before, noteWidth));
  const lines = markLinesOf(after, noteWidth);
  const changed = lines.filter((line) => !known.has(line));
  const total = `${countOf(lines.length, "mark")} on the image now; read_image_marks lists them all`;
  return changed.length === 0 ? [`Added or changed marks: none (${total})`] : [`Added or changed marks (${total}):`, ...changed];
}

async function imageSize(path: string): Promise<string> {
  const bytes = await readFile(path).catch(() => null);
  const size = bytes === null ? null : pngSize(bytes.subarray(0, 32));
  return size === null ? "" : ` (${size.width}×${size.height})`;
}

async function imageReport(vault: OpenedVault, imageId: ImageId, scene: Scene, marks: readonly string[]): Promise<string[]> {
  const layout = vault.session.layout;
  const composite = assetFile(layout, imageId, COMPOSITE_FILE);
  const crop = scene.crop === null ? "none" : `[${scene.crop.x}, ${scene.crop.y}, ${scene.crop.w}, ${scene.crop.h}]`;
  const canvas = scene.version === 2 && scene.canvas === true;
  const area = scene.crop ?? { w: scene.base.w, h: scene.base.h };
  return [
    canvas
      ? `Blank canvas: ${area.w}×${area.h} px (mark coordinates are in this space; change the size with canvas)`
      : `Original: ${scene.base.w}×${scene.base.h} px (mark coordinates are in this space) — ${assetFile(layout, imageId, ORIGINAL_FILE)}`,
    ...(canvas ? [] : [`Crop: ${crop}`]),
    `Shown in notes: ${composite}${await imageSize(composite)}`,
    ...marks,
  ];
}

/** 노트의 이 그림 블록을 다른 그림(사본)으로 바꾸고 크기를 맞춘다 */
export function withFigureImage(html: string, imageId: string, nextId: string, width: number, height: number): string {
  const figure = new RegExp(`(<figure\\b[^>]*\\bdata-img=")${imageId}("[^>]*>\\s*<img\\b)([^>]*)>`, "g");
  return html.replace(figure, (_whole, head: string, middle: string, attributes: string) => {
    const sized = attributes.replace(/\swidth="\d*"/, ` width="${width}"`).replace(/\sheight="\d*"/, ` height="${height}"`);
    return `${head}${nextId}${middle}${sized}>`;
  });
}

/** 그림을 보이는 노트가 하나면 그 노트. 없거나 여럿이면 note 를 달라고 한다 */
async function noteShowing(vault: OpenedVault, tree: VaultTree, imageId: ImageId): Promise<TreeNote> {
  const places = await notesContaining(vault, tree, `data-img="${imageId}"`);
  const [only] = places;
  if (places.length === 1 && only !== undefined) return requireNote(tree, only.id);
  if (places.length === 0) throw new ToolError(`No note shows image ${imageId}.`);
  const notes = places.map((place) => `- ${describeNote(tree, requireNote(tree, place.id))}`);
  throw new ToolError([`Nothing was saved. More than one note shows image ${imageId}; pass note to say which one:`, ...notes].join("\n"));
}

/** 그림을 보이는 노트의 본문 폭. 보이는 노트가 하나가 아니면 세로 노트 폭 */
async function noteWidthShowing(vault: OpenedVault, imageId: ImageId): Promise<number> {
  const places = await notesContaining(vault, await loadTree(vault.session), `data-img="${imageId}"`);
  const [only] = places;
  if (places.length !== 1 || only === undefined) return NOTE_WIDTH;
  const note = requireNote(await loadTree(vault.session), only.id);
  return noteWidthOf(readDocumentMeta(await vault.session.readNote(note.categoryPath, note.fileName))?.page ?? "portrait");
}

function editsOfArgs(args: Readonly<Record<string, unknown>>): MarkEdits {
  const problems = new MarkProblems();
  const list = (name: string): unknown[] => {
    const value = args[name];
    if (value === undefined) return [];
    if (Array.isArray(value)) return value;
    problems.add(name, "must be a list");
    return [];
  };
  const clear = args["clear"];
  if (clear !== undefined && typeof clear !== "boolean") problems.add("clear", "must be true or false");
  let edits: MarkEdits = {
    clear: clear === true,
    remove: list("remove").flatMap((target, index) => readTarget(target, `remove[${index}]`, problems) ?? []),
    update: list("update").flatMap((patch, index) => readPatch(patch, `update[${index}]`, problems) ?? []),
    add: args["add"] === undefined ? [] : readMarks(args["add"], "add", problems),
    crop: readCrop(args["crop"], "crop", problems),
    order: readOrder(args["order"], "order", problems),
    background: undefined,
  };
  const background = args["background"];
  if (background !== undefined) {
    if (typeof background === "string" && /^#[0-9a-fA-F]{6}$/.test(background)) edits = { ...edits, background: background.toLowerCase() };
    else problems.add("background", "must be a color like #ffffff");
  }
  const canvas = args["canvas"];
  if (canvas !== undefined) {
    const size = Array.isArray(canvas) && canvas.length === 2 && canvas.every((value) => Number.isInteger(value) && (value as number) >= 16 && (value as number) <= CANVAS_MAX) ? (canvas as [number, number]) : null;
    if (size === null) problems.add("canvas", `must be [width, height] in pixels, each 16-${CANVAS_MAX}`);
    else if (edits.crop !== undefined) problems.add("canvas", "give canvas or crop, not both");
    else edits = { ...edits, crop: { x: 0, y: 0, w: size[0], h: size[1] } };
  }
  if (problems.items.length > 0) throw new ToolError(["Nothing was saved. Fix these and send again:", ...problems.items.map((item) => `- ${item}`)].join("\n"));
  const nothing = !edits.clear && edits.remove.length === 0 && edits.update.length === 0 && edits.add.length === 0 && edits.crop === undefined && edits.order.length === 0 && edits.background === undefined;
  if (nothing) throw new ToolError("Nothing to change. Pass add, update, remove, clear, crop, order, or background.");
  return edits;
}

export function imageTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "read_image_marks",
      title: "Read image marks",
      description: "Reads the marks drawn on an image or blank canvas (shapes, connectors, text, numbered circles, highlights, mosaic/blur, pictures) with their IDs in drawing order (later ones on top), the size, the crop, and the image files. Use it before changing an existing image with edit_image_marks.",
      inputSchema: { type: "object", properties: { image: IMAGE_SCHEMA }, required: ["image"] },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const imageId = imageIdOf(requiredString(args, "image"));
        if (imageFileOf(vault, imageId) === null || (await isHiddenImage(vault, await loadTree(vault.session), imageId))) {
          // 없는 그림과 AI 에게 숨긴 그림에 같은 말로 답한다
          throw new ToolError(`Couldn't find image ${imageId}. Find image IDs in read_note (figure data-img).`);
        }
        const scene = await vault.session.readScene(imageId).catch((cause: unknown) => {
          throw new ToolError(`Couldn't read image ${imageId}: ${cause instanceof Error ? cause.message : String(cause)}`);
        });
        return [`Image ${imageId}`, ...(await imageReport(vault, imageId, scene, allMarks(scene, await noteWidthShowing(vault, imageId))))].join("\n");
      },
    },
    {
      name: "edit_image_marks",
      title: "Edit image marks",
      description: `Changes the marks on an image in a note: remove, update, add, then order, in that order; clear first removes every mark (pictures too); crop sets the visible area ([x, y, w, h] of the original, null for none). Point at existing marks with their ID from read_image_marks, or with the number shown on a counter. update changes only the fields you pass; passing only x and y moves the mark as it is. If other notes use the same image, this note gets its own copy and the others stay as they were. Returns the added and changed marks with their IDs and the image file to look at.
Mark fields are the ones read_image_marks shows (label: null removes a label). Before adding marks, read their format once with get_style_guide part "images".`,
      inputSchema: {
        type: "object",
        properties: {
          note: { ...NOTE_ID_SCHEMA, description: "The note that shows the image (starts with n_). Needed only when more than one note shows it" },
          image: IMAGE_SCHEMA,
          add: { type: "array", items: { type: "object" }, description: "Marks to draw (format: get_style_guide part \"images\")" },
          update: { type: "array", items: { type: "object" }, description: 'Changes like {"target": "<mark ID or counter number>", "color": "blue"} or {"target": 2, "x": 410, "y": 96}' },
          remove: { type: "array", items: { type: ["string", "integer"] }, description: "Mark IDs or counter numbers to remove" },
          clear: { type: "boolean", description: "Remove every existing mark first (default false)" },
          crop: { type: ["array", "null"], items: { type: "number" }, description: "[x, y, w, h] of the original to show, or null to show it all" },
          canvas: { type: "array", items: { type: "integer" }, description: "Blank canvas only: new [width, height] in pixels. The top-left stays put; marks outside are cut" },
          background: { type: "string", description: "Blank canvas only: background color like #ffffff" },
          order: { type: "array", items: { type: "object" }, description: 'Drawing order changes, applied after add: {"target": "<mark ID>", "to": "front"|"forward"|"backward"|"back"} or {"target": "<mark ID>", "above"|"below": "<mark ID>"}' },
        },
        required: ["image"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const imageId = imageIdOf(requiredString(args, "image"));
          const note = args["note"] === undefined ? await noteShowing(vault, tree, imageId) : requireNote(tree, requiredString(args, "note"));
          const edits = editsOfArgs(args);
          const fileProblems = await pictureFileProblems(edits);
          if (fileProblems.length > 0) throw new ToolError(["Nothing was saved. Fix these picture files and send again:", ...fileProblems.map((problem) => `- ${problem}`)].join("\n"));
          const html = await vault.session.readNote(note.categoryPath, note.fileName);
          if (!html.includes(`data-img="${imageId}"`)) throw new ToolError(`Note ${describeNote(tree, note)} doesn't show image ${imageId}. Find the image's note with find.`);
          const scene = await vault.session.readScene(imageId);
          const original = assetFile(vault.session.layout, imageId, ORIGINAL_FILE);
          const noteWidth = noteWidthOf(readDocumentMeta(html)?.page ?? "portrait");
          let drawn;
          try {
            [drawn] = await context.jobs.drawMarks(vault.session.config.appearance.bodyFont, [{ original, scene, edits, noteWidth }]);
          } catch (cause) {
            throw new ToolError(`Nothing was saved. ${cause instanceof Error ? cause.message : String(cause)}`);
          }
          if (drawn === undefined) throw new ToolError("Nothing was saved. DevNote didn't return the drawing.");
          if (args["canvas"] !== undefined && !(scene.version === 2 && scene.canvas === true)) throw new ToolError("Nothing was saved. canvas only works on a blank canvas; use crop on an image.");
          if (args["background"] !== undefined && !(scene.version === 2 && scene.canvas === true)) throw new ToolError("Nothing was saved. background only works on a blank canvas.");
          // 다른 노트도 쓰는 그림이면 이 노트 것만 사본으로 떼어 고친다(앱 이미지 편집과 같다)
          const begun = await vault.session.beginImageEdit(imageId, { categoryPath: note.categoryPath, fileName: note.fileName }, 1);
          const target = begun.imageId as ImageId;
          const after = withFigureImage(html, imageId, target, drawn.width, drawn.height);
          await vault.session.saveImageEdit(target, drawn.scene, drawn.png, drawn.pictures, {
            author: "ai",
            note: { categoryPath: note.categoryPath, fileName: note.fileName },
            noteSaveFollows: after !== html,
          });
          if (after !== html) await saveNoteFile(vault, note, html, after);
          const copied = target === imageId ? "" : ` Other notes use ${imageId}, so this note now has its own copy, ${target}.`;
          const checks = drawn.warnings.length === 0 ? [] : ["Check these (look at the image file and fix what isn't intended):", ...drawn.warnings.map((warning) => `- ${warning}`)];
          return [`Saved the marks on image ${target} in ${describeNote(tree, note)}.${copied}`, ...(await imageReport(vault, target, drawn.scene, changedMarks(scene, drawn.scene, noteWidth))), ...checks].join("\n");
        }),
    },
  ];
}
