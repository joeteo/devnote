import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "../../tests/e2e/app.js";
import { ROOT, record } from "../capture/recorder.js";
import * as scenes from "../capture/scenes.js";

/**
 * 소개 사이트(devnote-site)의 기능 영상(MP4)을 실제 앱으로 만든다. npm run site-media
 * 나오는 곳은 DEVNOTE_SITE_MEDIA, 없으면 이 저장소 옆의 devnote-site/public/media
 */
const OUTPUT = process.env["DEVNOTE_SITE_MEDIA"] ?? resolve(ROOT, "..", "devnote-site", "public", "media");
const mp4 = (name: string) => ({ mp4: join(OUTPUT, `${name}.mp4`) });

test.beforeAll(async () => {
  await mkdir(OUTPUT, { recursive: true });
});

const SCENES = [
  ["diagram", scenes.diagramScene],
  ["search", scenes.searchScene],
  ["slash-menu", scenes.slashMenuScene],
  ["image-editor", scenes.imageEditorScene],
  ["markdown-input", scenes.markdownInputScene, scenes.markdownInputPrepare],
  ["markdown-paste", scenes.markdownPasteScene, scenes.markdownPastePrepare],
  ["table", scenes.tableScene, scenes.tablePrepare],
  ["code-block", scenes.codeBlockScene, scenes.codeBlockPrepare],
  ["math", scenes.mathScene, scenes.mathPrepare],
  ["callout", scenes.calloutScene, scenes.calloutPrepare],
  ["text-format", scenes.textFormatScene, scenes.textFormatPrepare],
  ["figures", scenes.figuresScene, scenes.figuresPrepare],
] as const;

for (const [name, act, prepare] of SCENES) {
  test(`기능 영상: ${name}`, async () => {
    await record(mp4(name), act, prepare);
  });
}
