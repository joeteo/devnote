import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { LOCALES } from "../../src/shared/i18n/index.js";
import { test } from "../../tests/e2e/app.js";
import { ROOT, videoToGif } from "../capture/recorder.js";
import { SITE } from "../capture/site-sources.js";

/**
 * README 의 그림을 언어마다 사이트의 영상·캡처로 만든다. docs/images/<언어>/. npm run readme-images.
 * 사이트 영상(npm run site-media)을 먼저 만든다
 */
const OUTPUT = join(ROOT, "docs", "images");

/** README 맨 위 GIF 의 초당 장면 수. 1분 가까운 영상이라 GitHub 에서 뜨는 크기(9MB 안팎)에 맞춘다 */
const HERO_FPS = 8;

/** 기능 GIF 의 초당 장면 수 */
const FEATURE_FPS = 10;

/** GIF 로 바꾸는 사이트 기능 영상(public/media/<언어>/<이름>.mp4) */
const ANIMATIONS = ["ai-diagram", "ai-image-marks", "diagram", "table-formula", "image-editor", "slash-menu", "ai"] as const;

/** 그대로 쓰는 사이트 기능 캡처(public/images/<언어>/features/<이름>.png) */
const STILLS = ["mcp-connect"] as const;

for (const language of LOCALES) {
  const folder = join(OUTPUT, language);
  const media = join(SITE, "public", "media", language);

  test.describe(language, () => {
    test.beforeAll(async () => {
      await mkdir(folder, { recursive: true });
    });

    test("움직이는 그림: 첫 화면 영상", async () => {
      videoToGif(join(media, "hero.mp4"), join(folder, "hero.gif"), HERO_FPS);
    });

    for (const name of ANIMATIONS) {
      test(`움직이는 그림: ${name}`, async () => {
        videoToGif(join(media, `${name}.mp4`), join(folder, `${name}.gif`), FEATURE_FPS);
      });
    }

    for (const name of STILLS) {
      test(`그림: ${name}`, async () => {
        await copyFile(join(SITE, "public", "images", language, "features", `${name}.png`), join(folder, `${name}.png`));
      });
    }
  });
}
