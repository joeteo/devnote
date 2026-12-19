import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LOCALES } from "../../src/shared/i18n/index.js";
import { closeApp, test } from "../../tests/e2e/app.js";
import { joinClips, launch, record, scaledShot, shot, type Clip, type Scene } from "../capture/recorder.js";
import * as scenes from "../capture/scenes.js";
import * as stills from "../capture/stills.js";
import { DATASHEET_ANNOTATION, SITE, siteCapture } from "../capture/site-sources.js";

/**
 * 소개 사이트(devnote-site)의 영상(MP4)과 그림을 언어마다 실제 앱으로 만든다. npm run site-media
 * 기능 영상은 public/media/<언어>/<이름>.mp4, 첫 화면 영상은 그 hero.mp4(장면 시작 초는 hero.json), 앱 화면은 public/images/<언어>/overview.png,
 * 링크 미리보기 카드 그림(og:image)은 public/og/<언어>.png 에 나온다. 사이트 위치는 DEVNOTE_SITE
 */
const OUTPUT = join(SITE, "public", "media");

/** 기능 영상. 파일 이름과 장면. 그림 장면은 사이트의 캡처를 읽어 아래에서 따로 만든다 */
const SCENES: readonly (readonly [string, Scene])[] = [
  ["sequence", scenes.sequenceScene],
  ["packet", scenes.packetScene],
  ["register", scenes.registerScene],
  ["timing", scenes.timingScene],
  ["search", scenes.searchScene],
  ["slash-menu", scenes.slashMenuScene],
  ["markdown-input", scenes.markdownInputScene],
  ["markdown-paste", scenes.markdownPasteScene],
  ["table", scenes.tableScene],
  ["table-formula", scenes.tableFormulaScene],
  ["code-block", scenes.codeBlockScene],
  ["math", scenes.mathScene],
  ["callout", scenes.calloutScene],
  ["quick-open", scenes.quickOpenScene],
  ["organize-notes", scenes.organizeNotesScene],
  ["links", scenes.linksScene],
  ["history", scenes.historyScene],
  ["trash", scenes.trashScene],
  ["export", scenes.exportScene],
  ["mcp-connect", scenes.mcpConnectScene],
  ["ai", scenes.aiScene({ showHistory: true })],
  ["ai-diagram", scenes.aiDiagramScene],
  ["hide-from-ai", scenes.hideFromAiScene],
];

/** 첫 화면 영상에만 쓰는 장면. 사이트에 올리지 않는 media-src/<언어>/<이름>.mp4 로 찍는다 */
const HERO_SOURCES: readonly (readonly [string, Scene])[] = [
  ["text-format", scenes.textFormatScene],
  ["diagram-edit", scenes.diagramScene],
];

/**
 * 다이어그램 기능 영상: 흐름도를 그림 위에서 고친 뒤 시퀀스·패킷·타이밍·레지스터를 빠르게 지나간다.
 * 뒤 넷은 각 기능 영상에서 편집하는 대목만 잘라 쓴다. 초는 녹화를 보고 정했다
 */
const DIAGRAM_TOUR: readonly { readonly name: string; readonly from: number; readonly to?: number; readonly dropEnd?: number; readonly speed: number }[] = [
  { name: "diagram-edit", from: 0.6, dropEnd: 1.5, speed: 1.6 },
  { name: "sequence", from: 6, to: 22, speed: 4 },
  { name: "packet", from: 6, to: 14, speed: 3 },
  { name: "timing", from: 6, to: 16, speed: 3.5 },
  { name: "register", from: 6, to: 16, speed: 3.5 },
];

/** 기능 캡처. public/images/<언어>/features/<이름>.png 로 찍고 사이트 npm run media 가 WebP 로 바꾼다 */
const STILLS: readonly (readonly [string, stills.Still])[] = [
  ["text-format", stills.textFormat],
  ["callout", stills.callout],
  ["code-block", stills.codeBlock],
  ["math", stills.math],
  ["search", stills.search],
  ["mcp-connect", stills.mcpConnect],
  ["trash", stills.trash],
  ["local-storage", stills.localStorage],
  ["button-link", stills.buttonLink],
  ["symbols", stills.symbols],
  ["toggle", stills.toggle],
  ["landscape", stills.landscape],
  ["page-break", stills.pageBreak],
  ["folder-note", stills.folderNote],
  ["split-view", stills.splitView],
  ["favorites", stills.favorites],
];

/** 링크 미리보기 카드 그림의 규격 */
const OG_IMAGE = { width: 1200, height: 630 } as const;

/**
 * 첫 화면 영상: 쓰기 → 아키텍처 → 그림 표시 → 다이어그램 → 바뀐 곳. 기능 영상에서 잘라 빠르게 돌려 잇는다.
 * 사이트 src/i18n/home.ts 의 heroChapters 와 차례가 같다. 앞뒤로 잘라 내는 초와 배속은 녹화를 보고 정했다
 */
const HERO: readonly { readonly name: string; readonly from?: number; readonly dropEnd?: number; readonly speed?: number }[] = [
  { name: "text-format", from: 0.6, dropEnd: 0.8, speed: 3.5 },
  { name: "ai-diagram", from: 0.6, dropEnd: 0.6, speed: 2.2 },
  { name: "ai-image-marks", from: 0.6, dropEnd: 0.6, speed: 2.4 },
  { name: "diagram", speed: 1.8 },
  { name: "history", from: 0.6, dropEnd: 0.6, speed: 1.6 },
];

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

    for (const [name, scene] of HERO_SOURCES) {
      test(`첫 화면 장면: ${name}`, async () => {
        const sources = join(SITE, "media-src", language);
        await mkdir(sources, { recursive: true });
        await record({ mp4: join(sources, `${name}.mp4`) }, language, scene);
      });
    }

    for (const [name, still] of STILLS) {
      test(`기능 캡처: ${name}`, async () => {
        const features = join(SITE, "public", "images", language, "features");
        await mkdir(features, { recursive: true });
        const session = await launch(language, still.environment);
        try {
          const { page, clip } = await still.shoot(session);
          await session.page.mouse.move(0, 0);
          await page.waitForTimeout(400);
          await page.screenshot({ path: join(features, `${name}.png`), ...(clip === undefined ? {} : { clip }) });
        } finally {
          await closeApp(session.app);
          await rm(session.home, { recursive: true, force: true });
        }
      });
    }

    test("기능 영상: figures", async () => {
      const images = [await siteCapture("datasheet-figure.png"), await siteCapture("datasheet-text.png")];
      await record(mp4("figures"), language, scenes.figuresScene(images));
    });

    test("기능 영상: canvas", async () => {
      await record(mp4("canvas"), language, scenes.canvasScene(await siteCapture("canvas-board.png")));
    });

    test("기능 영상: ai-image-marks", async () => {
      await record(mp4("ai-image-marks"), language, scenes.aiMarksScene(await siteCapture("clock-tree.png")));
    });

    test("기능 영상: image-editor", async () => {
      await record(mp4("image-editor"), language, scenes.annotateScene(await siteCapture("datasheet-figure.png"), DATASHEET_ANNOTATION));
    });

    test("앱 화면과 미리보기 카드 그림", async () => {
      await mkdir(join(SITE, "public", "og"), { recursive: true });
      await mkdir(join(SITE, "public", "images", language), { recursive: true });
      const { app, page, home } = await launch(language);
      try {
        await shot(page, join(SITE, "public", "images", language, "overview.png"));
        await scaledShot({ app, page }, join(SITE, "public", "og", `${language}.png`), OG_IMAGE);
      } finally {
        await closeApp(app);
        await rm(home, { recursive: true, force: true });
      }
    });

    // 첫 화면 장면 diagram-edit 와 sequence·packet·timing·register 기능 영상이 있어야 한다
    test("기능 영상: diagram", async () => {
      const sources = join(SITE, "media-src", language);
      const clips: Clip[] = DIAGRAM_TOUR.map(({ name, ...trim }) => ({ file: name === "diagram-edit" ? join(sources, `${name}.mp4`) : join(folder, `${name}.mp4`), ...trim }));
      joinClips(clips, join(folder, "diagram.mp4"));
    });

    // 위 기능 영상이 있어야 한다. 한 언어만 다시 만들 때도 마지막에 둔다
    test("첫 화면 영상", async () => {
      const sourceOf = (name: string) => (HERO_SOURCES.some(([source]) => source === name) ? join(SITE, "media-src", language, `${name}.mp4`) : join(folder, `${name}.mp4`));
      const clips: Clip[] = HERO.map(({ name, ...trim }) => ({ file: sourceOf(name), ...trim }));
      const chapters = joinClips(clips, join(folder, "hero.mp4"));
      // 사이트가 영상 아래 장면 칩을 지금 장면에 맞춰 칠한다
      await writeFile(join(folder, "hero.json"), `${JSON.stringify({ chapters })}
`);
    });
  });
}
