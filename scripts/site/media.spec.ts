import { mkdir, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { LOCALES } from "../../src/shared/i18n/index.js";
import { closeApp, test } from "../../tests/e2e/app.js";
import { ROOT, launch, record, scaledShot, type Scene } from "../capture/recorder.js";
import * as scenes from "../capture/scenes.js";

/**
 * 소개 사이트(devnote-site)의 기능 영상(MP4)을 언어마다 실제 앱으로 만든다. npm run site-media
 * 사이트 저장소 위치는 DEVNOTE_SITE, 없으면 이 저장소 옆의 devnote-site. 영상은 그 public/media/<언어> 에,
 * 링크 미리보기 카드 그림(og:image)은 public/og/<언어>.png 에 나오고,
 * 그림 장면에 붙여 넣을 캡처는 그 media-src 에서 읽는다(언어와 관계없는 데이터시트 그림)
 */
const SITE = process.env["DEVNOTE_SITE"] ?? resolve(ROOT, "..", "devnote-site");
const OUTPUT = join(SITE, "public", "media");
const SOURCE = join(SITE, "media-src");
const capture = (name: string) => readFile(join(SOURCE, name));

const SCENES: readonly (readonly [string, Scene])[] = [
  ["diagram", scenes.diagramScene],
  ["search", scenes.searchScene],
  ["slash-menu", scenes.slashMenuScene],
  ["markdown-input", scenes.markdownInputScene],
  ["markdown-paste", scenes.markdownPasteScene],
  ["table", scenes.tableScene],
  ["code-block", scenes.codeBlockScene],
  ["math", scenes.mathScene],
  ["callout", scenes.calloutScene],
  ["text-format", scenes.textFormatScene],
  ["quick-open", scenes.quickOpenScene],
  ["links", scenes.linksScene],
  ["history", scenes.historyScene],
  ["trash", scenes.trashScene],
  ["export", scenes.exportScene],
];

/** 링크 미리보기 카드 그림의 규격 */
const OG_IMAGE = { width: 1200, height: 630 } as const;

/** 데이터시트 그림(733×476)에 표시하기. 좌표는 그림 위의 비율 */
const ANNOTATION: scenes.AnnotationPlan = {
  size: [733, 476],
  box: [[0.31, 0.6], [0.72, 0.95]],
  note: { at: [0.4, 0.29], arrow: [[0.52, 0.37], [0.52, 0.59]] },
  numbers: [[0.12, 0.73], [0.42, 0.56], [0.95, 0.73]],
  highlight: [[0.04, 0.245], [0.16, 0.245]],
  mosaic: [[0.87, 0.95], [0.985, 0.995]],
};

for (const language of LOCALES) {
  const folder = join(OUTPUT, language);
  const mp4 = (name: string) => ({ mp4: join(folder, `${name}.mp4`) });

  test.describe(language, () => {
    test.beforeAll(async () => {
      await mkdir(folder, { recursive: true });
    });

    for (const [name, scene] of SCENES) {
      test(`기능 영상: ${name}`, async () => {
        await record(mp4(name), language, scene);
      });
    }

    test("미리보기 카드 그림", async () => {
      await mkdir(join(SITE, "public", "og"), { recursive: true });
      const { app, page, home } = await launch(language);
      try {
        await scaledShot({ app, page }, join(SITE, "public", "og", `${language}.png`), OG_IMAGE);
      } finally {
        await closeApp(app);
        await rm(home, { recursive: true, force: true });
      }
    });

    test("기능 영상: figures", async () => {
      const images = [await capture("datasheet-figure.png"), await capture("datasheet-text.png")];
      await record(mp4("figures"), language, scenes.figuresScene(images));
    });

    test("기능 영상: image-editor", async () => {
      await record(mp4("image-editor"), language, scenes.annotateScene(await capture("datasheet-figure.png"), ANNOTATION));
    });
  });
}
