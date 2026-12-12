import { describe, expect, it } from "vitest";
import { removeEdgeBackground } from "../../src/renderer/image-editor/background-removal.js";

class TestImageData {
  constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
}
globalThis.ImageData ??= TestImageData as unknown as typeof ImageData;

/** 흰 바탕 가운데에 빨간 네모, 그 안에 흰 구멍 */
function photo(): ImageData {
  const size = 9;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 2; y <= 6; y += 1) {
    for (let x = 2; x <= 6; x += 1) {
      if (x === 4 && y === 4) continue;
      const index = (y * size + x) * 4;
      data[index + 1] = 0;
      data[index + 2] = 0;
    }
  }
  return new ImageData(data, size, size);
}

const alphaAt = (image: ImageData, x: number, y: number): number => image.data[(y * image.width + x) * 4 + 3] as number;

describe("removeEdgeBackground", () => {
  it("테두리에서 이어진 배경색만 지우고 물체와 그 안의 같은 색은 남긴다", () => {
    const result = removeEdgeBackground(photo(), 25);
    expect(alphaAt(result, 0, 0)).toBe(0);
    expect(alphaAt(result, 1, 4)).toBe(0);
    expect(alphaAt(result, 3, 3)).toBe(255);
    expect(alphaAt(result, 4, 4)).toBe(255);
  });

  it("허용 범위 밖의 비슷한 색은 남긴다", () => {
    const image = photo();
    // 왼쪽 위 구석을 연한 회색으로
    image.data.set([200, 200, 200, 255], 0);
    expect(alphaAt(removeEdgeBackground(image, 5), 0, 0)).toBe(255);
    expect(alphaAt(removeEdgeBackground(image, 60), 0, 0)).toBe(0);
  });
});
