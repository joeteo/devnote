/**
 * 앱 아이콘 파일을 만든다(npm run icons). resources/icon.svg 하나가 원본이다.
 * - icon.png 1024px: Linux 는 electron-builder 가 이것에서 만든다
 * - icon-mac.png 1024px: macOS(.icns). macOS 앱 아이콘은 캔버스 안에 여백을 두고 그린다(1024 중 824 격자)
 * - icon.ico: Windows 설치 파일·실행 파일. 크기별 그림을 PNG 로 담는다
 * Windows·Linux 아이콘(작업 표시줄)은 육각형을 OS_ICON_SCALE 만큼 키워 그린다. 육각형은 모서리가 비어 같은 칸의 사각
 * 아이콘보다 작아 보인다. macOS 는 824 격자를 넘으면 macOS 26 이 회색 틀에 넣어 더 작아지므로 키우지 않는다. 앱 안 로고는 icon.svg 그대로다
 * SVG 를 그리려고 Electron 의 화면(canvas)을 빌린다. 픽셀 크기가 화면 배율과 상관없이 정확하다.
 */
const { app, BrowserWindow } = require("electron");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const RESOURCES = join(__dirname, "..", "resources");
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

/** macOS 아이콘의 그림 크기(1024 캔버스 기준). Apple 앱 아이콘 격자의 본체 크기다 */
const MAC_ARTWORK = 824;
/** OS 아이콘에서 육각형을 키우는 비율. 1.09 면 육각형 위아래 끝이 캔버스에 거의 닿는다 */
const OS_ICON_SCALE = 1.09;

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
  /** size 크기 캔버스 가운데에 artwork 크기로 그린다 */
  const render = async (size, artwork = size) => {
    const dataUrl = await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = ${size};
        canvas.height = ${size};
        const offset = (${size} - ${artwork}) / 2;
        canvas.getContext("2d").drawImage(image, offset, offset, ${artwork}, ${artwork});
        resolve(canvas.toDataURL("image/png"));
      };
      image.onerror = reject;
      image.src = "data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}";
    })`);
    return Buffer.from(dataUrl.split(",")[1], "base64");
  };
  writeFileSync(join(RESOURCES, "icon.png"), await render(1024, 1024 * OS_ICON_SCALE));
  writeFileSync(join(RESOURCES, "icon-mac.png"), await render(1024, MAC_ARTWORK));
  const images = [];
  for (const size of ICO_SIZES) images.push({ size, png: await render(size, size * OS_ICON_SCALE) });
  writeFileSync(join(RESOURCES, "icon.ico"), toIco(images));
  app.quit();
});
