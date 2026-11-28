import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { BrowserWindow, app } from "electron";

const currentDirectory = dirname(fileURLToPath(import.meta.url));

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: join(currentDirectory, "../preload/index.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  window.once("ready-to-show", () => window.show());

  const devServerUrl = process.env["ELECTRON_RENDERER_URL"];
  if (undefined === devServerUrl) {
    void window.loadFile(join(currentDirectory, "../renderer/index.html"));
  } else {
    void window.loadURL(devServerUrl);
  }

  return window;
}

void app.whenReady().then(() => {
  createMainWindow();

  app.on("activate", () => {
    if (0 === BrowserWindow.getAllWindows().length) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if ("darwin" !== process.platform) app.quit();
});
