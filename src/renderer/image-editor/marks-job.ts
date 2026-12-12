import type { MarksViewOutcome } from "@shared/app-job.js";
import type { BinaryFileData } from "@excalidraw/excalidraw/types";
import { renderComposite } from "./composite.js";
import { applyMarkEdits, type MarkPictures } from "./mark-edits.js";
import { checkMarks } from "./mark-checks.js";
import { imageFile, sceneElements } from "./excalidraw-scene.js";
import { blobDataUrl } from "./effects.js";
import { dataUrlBytes, pictureLimit, readPicture } from "./pictures.js";
import { drawingFontReady, setDrawingFont } from "../styles/fonts.js";

/**
 * 창 없는 표시 그리기 화면(설계서 11.4절). 앱이 숨은 창에 ?job=marks 로 띄운다.
 * 그림마다 표시 고치기를 장면에 입히고, 편집기와 같은 엔진으로 합성 그림을 그려 돌려준다.
 * 넣을 그림 파일은 편집기에서 넣을 때처럼 PNG 로 읽는다(투명도는 그대로).
 */
export async function runMarksJob(): Promise<void> {
  try {
    const request = await window.devnote.job.marksRequest();
    setDrawingFont(request.bodyFont);
    await drawingFontReady();
    const outcomes: MarksViewOutcome[] = [];
    for (const [index, item] of request.images.entries()) {
      const prefix = request.images.length === 1 ? "" : `Image ${index + 1}: `;
      try {
        const image = await createImageBitmap(new Blob([item.original as Uint8Array<ArrayBuffer>], { type: "image/png" }));
        const files: Record<string, BinaryFileData> = Object.fromEntries(await Promise.all(Object.entries(item.pictures).map(async ([id, png]) => [id, imageFile(id, await blobDataUrl(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" })))] as const)));
        const made: Record<string, Uint8Array> = {};
        // 넣을 그림 파일: 편집기처럼 PNG 로 읽고 너무 크면 줄인다
        const area = item.scene.crop ?? { x: 0, y: 0, w: item.scene.base.w, h: item.scene.base.h };
        const byFile = new Map<string, string>();
        for (const [path, bytes] of Object.entries(item.sources)) {
          const picture = await readPicture(new Blob([bytes as Uint8Array<ArrayBuffer>]), pictureLimit(area)).catch(() => {
            throw new Error(`Couldn't read the picture file ${path}`);
          });
          files[picture.id] = imageFile(picture.id, picture.dataURL);
          made[picture.id] = dataUrlBytes(picture.dataURL);
          byFile.set(path, picture.id);
        }
        const sizes = new Map<string, readonly [number, number]>();
        for (const [id, file] of Object.entries(files)) {
          const bitmap = await createImageBitmap(new Blob([dataUrlBytes(file.dataURL) as Uint8Array<ArrayBuffer>]));
          sizes.set(id, [bitmap.width, bitmap.height]);
          bitmap.close();
        }
        const pictures: MarkPictures = { byFile, sizes };
        const scene = applyMarkEdits(item.scene, item.edits, item.noteWidth, pictures);
        const composite = await renderComposite(image, scene, files);
        image.close();
        // 캔버스는 자르기(정한 크기)나 원본 크기를 벗어난 것을 알린다
        const canvasArea = scene.canvas === true ? (scene.crop ?? { x: 0, y: 0, w: scene.base.w, h: scene.base.h }) : null;
        const warnings = checkMarks(sceneElements(scene), canvasArea);
        // 장면이 쓰는 새 그림만 돌려준다(고치다 바뀐 그림은 버린다)
        const used = new Set(scene.elements.flatMap((element) => (typeof element["fileId"] === "string" ? [element["fileId"]] : [])));
        const kept = Object.fromEntries(Object.entries(made).filter(([id]) => used.has(id)));
        outcomes.push({ scene, png: composite.png, width: composite.width, height: composite.height, warnings, pictures: kept });
      } catch (cause) {
        throw new Error(`${prefix}${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    await window.devnote.job.done({ ok: true, value: outcomes });
  } catch (cause) {
    await window.devnote.job.done({ ok: false, error: cause instanceof Error ? cause.message : String(cause) });
  }
}

