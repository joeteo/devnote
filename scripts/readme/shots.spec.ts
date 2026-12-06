import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { LOCALES } from "../../src/shared/i18n/index.js";
import { closeApp, test } from "../../tests/e2e/app.js";
import { ROOT, launch, record, shot, type Scene } from "../capture/recorder.js";
import { diagramScene, imageEditorScene, mcpConnectScene, searchScene, slashMenuScene } from "../capture/scenes.js";

/** README 의 화면 캡처와 움직이는 그림을 언어마다 실제 앱으로 만든다. docs/images/<언어>/. npm run readme-images */
const OUTPUT = join(ROOT, "docs", "images");

/** 움직이는 그림. 파일 이름, 시험 이름, 장면 */
const ANIMATIONS: readonly (readonly [string, string, Scene])[] = [
  ["diagram", "다이어그램을 코드로 고치면 그림이 따라온다", diagramScene],
  ["search", "모든 노트에서 찾아 그 자리로 가기", searchScene],
  ["slash-menu", "/ 메뉴로 블록 넣기", slashMenuScene],
  ["image-editor", "이미지에 화살표와 글 그리기", imageEditorScene],
  ["mcp-connect", "설정에서 Claude Code 에 연결하기", mcpConnectScene],
];

for (const language of LOCALES) {
  const folder = join(OUTPUT, language);

  test.describe(language, () => {
    test.beforeAll(async () => {
      await mkdir(folder, { recursive: true });
    });

    test("화면 캡처", async () => {
      const { app, page, home } = await launch(language);
      try {
        await shot(page, join(folder, "overview.png"));
      } finally {
        await closeApp(app);
        await rm(home, { recursive: true, force: true });
      }
    });

    for (const [name, title, scene] of ANIMATIONS) {
      test(`움직이는 그림: ${title}`, async () => {
        await record({ gif: join(folder, `${name}.gif`) }, language, scene);
      });
    }
  });
}
