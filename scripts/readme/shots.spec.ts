import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { closeApp, test } from "../../tests/e2e/app.js";
import { ROOT, launch, record, shot } from "../capture/recorder.js";
import { diagramScene, imageEditorScene, searchScene, slashMenuScene } from "../capture/scenes.js";

/** README 의 화면 캡처와 움직이는 그림을 실제 앱으로 만든다. npm run readme-images */
const OUTPUT = join(ROOT, "docs", "images");
const gif = (name: string) => ({ gif: join(OUTPUT, `${name}.gif`) });

test.beforeAll(async () => {
  await mkdir(OUTPUT, { recursive: true });
});

test("화면 캡처", async () => {
  const { app, page, home } = await launch();
  try {
    await shot(page, join(OUTPUT, "overview.png"));
  } finally {
    await closeApp(app);
    await rm(home, { recursive: true, force: true });
  }
});

test("움직이는 그림: 다이어그램을 코드로 고치면 그림이 따라온다", async () => {
  await record(gif("diagram"), diagramScene);
});

test("움직이는 그림: 모든 노트에서 찾아 그 자리로 가기", async () => {
  await record(gif("search"), searchScene);
});

test("움직이는 그림: / 메뉴로 블록 넣기", async () => {
  await record(gif("slash-menu"), slashMenuScene);
});

test("움직이는 그림: 이미지에 화살표와 글 그리기", async () => {
  await record(gif("image-editor"), imageEditorScene);
});
