import type { ImageCopySource } from "@shared/ipc/contract.js";
import { renderDiagram } from "../diagram/mermaid-render.js";
import { diagramPng } from "../diagram/diagram-image.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import type { FigureId } from "./figure-id.js";
import { editorText } from "./messages/index.js";

/**
 * 그림을 OS 클립보드에 그림으로 넣는다. 이미지는 원래 크기로(source: 표시를 올린 결과·편집 전 원본),
 * 다이어그램은 흰 바탕 PNG 로 그려서 넣는다
 */
export function copyFigureImage(figure: FigureId, source: ImageCopySource = "composite"): void {
  const copied = figure.kind === "image" ? window.devnote.vault.copyImage(figure.id, source) : copyDiagram(figure.source);
  void copied
    .then(() => reportNotice({ level: "info", text: editorText().imageCopied }))
    .catch((cause: unknown) => reportError(editorText().couldNotCopyImage, cause));
}

async function copyDiagram(source: string): Promise<void> {
  const drawn = await renderDiagram(source);
  if (!drawn.ok) throw new Error(drawn.error);
  await window.devnote.clipboard.writePng(await diagramPng(drawn.svg));
}
