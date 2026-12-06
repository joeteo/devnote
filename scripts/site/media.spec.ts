import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "../../tests/e2e/app.js";
import { ROOT, record } from "../capture/recorder.js";
import * as scenes from "../capture/scenes.js";

/**
 * 소개 사이트(devnote-site)의 기능 영상(MP4)을 실제 앱으로 만든다. npm run site-media
 * 사이트 저장소 위치는 DEVNOTE_SITE, 없으면 이 저장소 옆의 devnote-site. 영상은 그 public/media 에 나오고,
 * 그림 장면에 붙여 넣을 캡처는 그 media-src 에서 읽는다
 */
const SITE = process.env["DEVNOTE_SITE"] ?? resolve(ROOT, "..", "devnote-site");
const OUTPUT = join(SITE, "public", "media");
const SOURCE = join(SITE, "media-src");
const mp4 = (name: string) => ({ mp4: join(OUTPUT, `${name}.mp4`) });
const capture = (name: string) => readFile(join(SOURCE, name));

test.beforeAll(async () => {
  await mkdir(OUTPUT, { recursive: true });
});

const SCENES = [
  ["diagram", scenes.diagramScene],
  ["search", scenes.searchScene],
  ["slash-menu", scenes.slashMenuScene],
  ["markdown-input", scenes.markdownInputScene, scenes.markdownInputPrepare],
  ["markdown-paste", scenes.markdownPasteScene, scenes.markdownPastePrepare],
  ["table", scenes.tableScene, scenes.tablePrepare],
  ["code-block", scenes.codeBlockScene, scenes.codeBlockPrepare],
  ["math", scenes.mathScene, scenes.mathPrepare],
  ["callout", scenes.calloutScene, scenes.calloutPrepare],
  ["text-format", scenes.textFormatScene, scenes.textFormatPrepare],
  ["quick-open", scenes.quickOpenScene, scenes.quickOpenPrepare],
  ["links", scenes.linksScene, scenes.linksPrepare],
  ["history", scenes.historyScene, scenes.historyPrepare],
  ["trash", scenes.trashScene],
  ["export", scenes.exportScene],
] as const;

for (const [name, act, prepare] of SCENES) {
  test(`기능 영상: ${name}`, async () => {
    await record(mp4(name), act, prepare);
  });
}

test("기능 영상: figures", async () => {
  const images = [await capture("datasheet-figure.png"), await capture("datasheet-text.png")];
  await record(mp4("figures"), scenes.figuresScene(images, ["PDR_ON 타이밍", "레귤레이터 동작 모드"]), scenes.figuresPrepare());
});

/** 데이터시트 그림(733×476)에 표시하기. 좌표는 그림 위의 비율 */
test("기능 영상: image-editor", async () => {
  const png = await capture("datasheet-figure.png");
  const plan: scenes.AnnotationPlan = {
    size: [733, 476],
    box: [[0.31, 0.6], [0.72, 0.95]],
    note: { at: [0.4, 0.29], text: "리셋이 풀리는 구간", arrow: [[0.52, 0.37], [0.52, 0.59]] },
    numbers: [[0.12, 0.73], [0.42, 0.56], [0.95, 0.73]],
    highlight: [[0.04, 0.245], [0.16, 0.245]],
    mosaic: [[0.87, 0.95], [0.985, 0.995]],
  };
  await record(mp4("image-editor"), scenes.annotateScene(plan), scenes.annotatePrepare(png));
});
