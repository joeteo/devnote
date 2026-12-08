import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { LOCALES } from "../../src/shared/i18n/index.js";
import { test } from "../../tests/e2e/app.js";
import { ROOT, record, videoToGif, type Scene } from "../capture/recorder.js";
import { aiScene, annotateScene, diagramScene, mcpConnectScene, searchScene, slashMenuScene } from "../capture/scenes.js";
import { DATASHEET_ANNOTATION, SITE, siteCapture } from "../capture/site-sources.js";

/** README 의 움직이는 그림을 언어마다 실제 앱으로 만든다. docs/images/<언어>/. npm run readme-images */
const OUTPUT = join(ROOT, "docs", "images");

/** README 맨 위 GIF 의 초당 장면 수. 1분 가까운 영상이라 GitHub 에서 뜨는 크기(9MB 안팎)에 맞춘다 */
const HERO_FPS = 12;

/** 움직이는 그림. 파일 이름, 시험 이름, 장면 */
const ANIMATIONS: readonly (readonly [string, string, Scene])[] = [
  ["diagram", "다이어그램을 그림 위에서 고치고 코드로도 고친다", diagramScene],
  ["search", "모든 노트에서 찾아 그 자리로 가기", searchScene],
  ["slash-menu", "/ 메뉴로 블록 넣기", slashMenuScene],
  ["mcp-connect", "설정에서 Claude Code 에 연결하기", mcpConnectScene],
  ["ai", "Claude Code 가 노트를 만들고 버전 기록에 AI 로 남는다", aiScene({ showHistory: true })],
];

for (const language of LOCALES) {
  const folder = join(OUTPUT, language);

  test.describe(language, () => {
    test.beforeAll(async () => {
      await mkdir(folder, { recursive: true });
    });

    // README 맨 위. 사이트 첫 화면 영상을 GIF 로 바꾼다. npm run site-media 로 그 영상을 먼저 만든다
    test("움직이는 그림: 첫 화면 영상", async () => {
      videoToGif(join(SITE, "public", "media", language, "hero.mp4"), join(folder, "hero.gif"), HERO_FPS);
    });

    // 붙여 넣는 캡처는 사이트 저장소에 있다(site-sources)
    test("움직이는 그림: 캡처에 표시하기", async () => {
      await record({ gif: join(folder, "image-editor.gif") }, language, annotateScene(await siteCapture("datasheet-figure.png"), DATASHEET_ANNOTATION));
    });

    for (const [name, title, scene] of ANIMATIONS) {
      test(`움직이는 그림: ${title}`, async () => {
        await record({ gif: join(folder, `${name}.gif`) }, language, scene);
      });
    }
  });
}
