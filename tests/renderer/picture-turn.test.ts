import { describe, expect, it } from "vitest";
import { turnedPicture } from "../../src/renderer/image-editor/picture-turn.js";

describe("그림 돌리기·대칭", () => {
  const plain = { angle: 0, scale: [1, 1] as const };

  it("왼쪽·오른쪽으로 90° 돌리고 네 번 돌리면 제자리다", () => {
    expect(turnedPicture(plain, "right").angle).toBeCloseTo(Math.PI / 2, 9);
    expect(turnedPicture(plain, "left").angle).toBeCloseTo((Math.PI * 3) / 2, 9);
    let turned: { angle: number; scale: readonly [number, number] } = plain;
    for (let index = 0; index < 4; index += 1) turned = turnedPicture(turned, "right");
    expect(Math.min(turned.angle, Math.PI * 2 - turned.angle)).toBeCloseTo(0, 9);
  });

  it("좌우·상하 대칭은 화면 기준이라 돌린 그림은 각도도 뒤집힌다", () => {
    expect(turnedPicture(plain, "horizontal")).toEqual({ angle: 0, scale: [-1, 1] });
    expect(turnedPicture(plain, "vertical")).toEqual({ angle: 0, scale: [1, -1] });
    const flipped = turnedPicture({ angle: Math.PI / 2, scale: [1, 1] }, "horizontal");
    expect(flipped.angle).toBeCloseTo((Math.PI * 3) / 2, 9);
    expect(flipped.scale).toEqual([-1, 1]);
  });
});
