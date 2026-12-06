/**
 * 앱 아이콘 파일을 만든다(npm run icons). resources/icon.svg 하나가 원본이다.
 * - icon.png 1024px: macOS(.icns)·Linux 는 electron-builder 가 이것에서 만든다
 * - icon.ico: Windows 설치 파일·실행 파일. 크기별 그림을 PNG 로 담는다
 * SVG 를 그리려고 Electron 의 화면(canvas)을 빌린다. 픽셀 크기가 화면 배율과 상관없이 정확하다.
 */
const { app, BrowserWindow } = require("electron");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const RESOURCES = join(__dirname, "..", "resources");
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

/** PNG 여러 장을 ICO 로 묶는다(Windows Vista 부터 PNG 를 그대로 담을 수 있다) */
function toIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

app.whenReady().then(async () => {
  const svg = readFileSync(join(RESOURCES, "icon.svg"), "utf8");
  const window = new BrowserWindow({ show: false });
  await window.loadURL("about:blank");
  const render = async (size) => {
    const dataUrl = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = ${size};
        canvas.height = ${size};
        canvas.getContext("2d").drawImage(image, 0, 0, ${size}, ${size});
        resolve(canvas.toDataURL("image/png"));
      };
      image.onerror = reject;
      image.src = "data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}";
    })`);
    return Buffer.from(dataUrl.split(",")[1], "base64");
  };
  writeFileSync(join(RESOURCES, "icon.png"), await render(1024));
  const images = [];
  for (const size of ICO_SIZES) images.push({ size, png: await render(size) });
  writeFileSync(join(RESOURCES, "icon.ico"), toIco(images));
  app.quit();
});
