import { ClipboardItem, clipboard, ipcMain } from "electron";
import { CLIPBOARD_CHANNEL } from "@shared/ipc/contract.js";
import { pngSize } from "@main/vault/index.js";
import { ipcText } from "./messages/index.js";

/** PNG 를 OS 클립보드에 그림으로 넣는다 */
export async function writePngToClipboard(png: Uint8Array): Promise<void> {
  if (pngSize(png) === null) throw new Error(ipcText().notPngBytes);
  await clipboard.write([new ClipboardItem({ "image/png": new Blob([png], { type: "image/png" }) })]);
}

/** 화면이 만든 그림(다이어그램을 그린 PNG)을 OS 클립보드에 넣는다 */
export function registerClipboardChannel(): () => void {
  ipcMain.handle(CLIPBOARD_CHANNEL.writePng, (_event, png: unknown) => {
    if (!(png instanceof Uint8Array)) throw new Error(ipcText().notPngBytes);
    return writePngToClipboard(png);
  });
  // 그림으로 바꾼 SVG 는 앱에 든 글꼴을 쓰지 못한다. 내보내기처럼 쓴 글자만 담은 글꼴을 넣는다.
  // 글꼴 줄이기 부품은 처음 쓸 때 불러온다(설계서 12.2절)
  ipcMain.handle(CLIPBOARD_CHANNEL.diagramFontCss, async (_event, text: unknown) => {
    const { embeddedFontCss } = await import("@main/export/export-fonts.js");
    return embeddedFontCss({ text: typeof text === "string" ? text : "", codeText: "", bodyFont: null, forPrint: false });
  });
  return () => {
    for (const channel of Object.values(CLIPBOARD_CHANNEL)) ipcMain.removeHandler(channel);
  };
}
