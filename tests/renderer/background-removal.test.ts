import { describe, expect, it } from "vitest";
import { removeEdgeBackground } from "../../src/renderer/image-editor/background-removal.js";

class TestImageData {
  constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
}
globalThis.ImageData ??= TestImageData as unknown as typeof ImageData;

const SIZE = 60;

/** 흰 바탕에 빨간 고리(두께 6). 고리 안쪽은 갇힌 흰 바탕(36×36), 고리 위에 흰 점 하나(반사광) */
function ring(): ImageData {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let y = 6; y < 54; y += 1) {
    for (let x = 6; x < 54; x += 1) {
      if (x >= 12 && x < 48 && y >= 12 && y < 48) continue;
      const index = (y * SIZE + x) * 4;
      data[index + 1] = 0;
      data[index + 2] = 0;
    }
  }
  data.set([255, 255, 255, 255], (8 * SIZE + 8) * 4);
  return new ImageData(data, SIZE, SIZE);
}

const alphaAt = (image: ImageData, x: number, y: number): number => image.data[(y * image.width + x) * 4 + 3] as number;

describe("removeEdgeBackground", () => {
  it("테두리에 닿은 바탕과 고리 안에 갇힌 큰 바탕을 지우고, 물체 위 작은 흰 점은 남긴다", () => {
    const result = removeEdgeBackground(ring(), 25);
    expect(alphaAt(result, 0, 0)).toBe(0);
    expect(alphaAt(result, 30, 30)).toBe(0);
    expect(alphaAt(result, 8, 8)).toBe(255);
    expect(alphaAt(result, 9, 30)).toBe(255);
  });

  it("남기기로 누른 지운 덩어리는 되살리고, 지우기로 누른 곳은 누른 색과 이어진 곳을 지운다. 반대 상태의 자리를 누르면 그대로다", () => {
    const kept = removeEdgeBackground(ring(), 25, [{ x: 30, y: 30, keep: true }]);
    expect(alphaAt(kept, 30, 30)).toBe(255);
    expect(alphaAt(kept, 0, 0)).toBe(0);
    const erased = removeEdgeBackground(ring(), 25, [{ x: 9, y: 30, keep: false }]);
    expect(alphaAt(erased, 9, 30)).toBe(0);
    expect(alphaAt(erased, 50, 9)).toBe(0);
    expect(alphaAt(removeEdgeBackground(ring(), 25, [{ x: 9, y: 30, keep: true }]), 9, 30)).toBe(255);
    expect(alphaAt(removeEdgeBackground(ring(), 25, [{ x: 30, y: 30, keep: false }]), 30, 30)).toBe(0);
  });

  it("허용 범위 밖의 비슷한 색은 남긴다", () => {
    const image = ring();
    image.data.set([200, 200, 200, 255], 0);
    expect(alphaAt(removeEdgeBackground(image, 5), 0, 0)).toBe(255);
    expect(alphaAt(removeEdgeBackground(image, 60), 0, 0)).toBe(0);
  });

  it("경계의 섞인 픽셀은 반투명이 되고 섞인 배경색이 빠진다", () => {
    const image = ring();
    // 고리 바깥 경계 한 픽셀을 흰색이 많이 섞인 빨강으로
    const index = (30 * SIZE + 5) * 4;
    image.data.set([255, 200, 200, 255], index);
    const result = removeEdgeBackground(image, 25);
    const alpha = result.data[index + 3] as number;
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThan(255);
    expect(result.data[index + 1] as number).toBeLessThan(200);
  });
});
