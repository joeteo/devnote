import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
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
  ["diagram", scenes.diagramScene],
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
  ["text-format", scenes.textFormatScene],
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
 * 첫 화면 영상: 쓰기 → 캡처 편집 → 다이어그램 → AI. 기능 영상에서 잘라 이어 붙인다(AI 는 버전 기록 없이 따로 찍는다).
 * 앞뒤로 잘라 내는 초는 녹화를 보고 정했다. 각 장면이 한 가지를 보이는 데까지만 쓴다
 */
const HERO: readonly { readonly name: string; readonly from?: number; readonly dropEnd?: number; readonly speed?: number }[] = [
  { name: "markdown-input", from: 0.6, dropEnd: 0.8, speed: 1.6 },
  { name: "image-editor", from: 0.6, dropEnd: 1.0, speed: 1.6 },
  { name: "diagram", from: 0.6, dropEnd: 0.8, speed: 1.6 },
];
/** 첫 화면의 AI 장면. 기능 영상과 달리 버전 기록 없이 따로 찍는다 */
const HERO_AI = { from: 0.6, dropEnd: 0.6, speed: 1.4 } as const;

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

    // 위 기능 영상이 있어야 한다. 한 언어만 다시 만들 때도 마지막에 둔다
    test("첫 화면 영상", async () => {
      const work = await mkdtemp(join(tmpdir(), "devnote-hero-"));
      try {
        const ai = join(work, "ai.mp4");
        await record({ mp4: ai }, language, scenes.aiScene({ showHistory: false }));
        const clips: Clip[] = [...HERO.map(({ name, ...trim }) => ({ file: join(folder, `${name}.mp4`), ...trim })), { file: ai, ...HERO_AI }];
        const chapters = joinClips(clips, join(folder, "hero.mp4"));
        // 사이트가 영상 아래 장면 칩을 지금 장면에 맞춰 칠한다
        await writeFile(join(folder, "hero.json"), `${JSON.stringify({ chapters })}
`);
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    });
  });
}
