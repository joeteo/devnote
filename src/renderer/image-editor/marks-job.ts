import type { MarksViewOutcome } from "@shared/app-job.js";
import { renderComposite } from "./composite.js";
import { applyMarkEdits } from "./mark-edits.js";
import { checkMarks } from "./mark-checks.js";
import { imageFile, sceneElements } from "./excalidraw-scene.js";
import { blobDataUrl } from "./effects.js";
import { drawingFontReady, setDrawingFont } from "../styles/fonts.js";

/**
 * 창 없는 표시 그리기 화면(설계서 11.4절). 앱이 숨은 창에 ?job=marks 로 띄운다.
 * 그림마다 표시 고치기를 장면에 입히고, 편집기와 같은 엔진으로 합성 그림을 그려 돌려준다.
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
        const scene = applyMarkEdits(item.scene, item.edits);
        const files = Object.fromEntries(await Promise.all(Object.entries(item.pictures).map(async ([id, png]) => [id, imageFile(id, await blobDataUrl(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" })))] as const)));
        const composite = await renderComposite(image, scene, files);
        image.close();
        // 캔버스는 자르기(정한 크기)나 원본 크기를 벗어난 것을 알린다
        const area = scene.canvas === true ? (scene.crop ?? { x: 0, y: 0, w: scene.base.w, h: scene.base.h }) : null;
        const warnings = checkMarks(sceneElements(scene), area);
        outcomes.push({ scene, png: composite.png, width: composite.width, height: composite.height, warnings });
      } catch (cause) {
        throw new Error(`${prefix}${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    await window.devnote.job.done({ ok: true, value: outcomes });
  } catch (cause) {
    await window.devnote.job.done({ ok: false, error: cause instanceof Error ? cause.message : String(cause) });
  }
}
