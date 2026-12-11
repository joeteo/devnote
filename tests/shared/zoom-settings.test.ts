import { describe, expect, it } from "vitest";
import { normalizeAppSettings, steppedZoom } from "../../src/shared/app-settings.js";

describe("확대 배율", () => {
  it("10% 단계로 50~200% 안에서 움직인다", () => {
    expect(steppedZoom(100, 1)).toBe(110);
    expect(steppedZoom(100, -1)).toBe(90);
    expect(steppedZoom(200, 1)).toBe(200);
    expect(steppedZoom(50, -1)).toBe(50);
  });

  it("저장된 값이 틀렸으면 100% 로 읽는다", () => {
    expect(normalizeAppSettings({}).appZoom).toBe(100);
    expect(normalizeAppSettings({ appZoom: 130, bodyZoom: 70 })).toMatchObject({ appZoom: 130, bodyZoom: 70 });
    expect(normalizeAppSettings({ appZoom: 135, bodyZoom: 300 })).toMatchObject({ appZoom: 100, bodyZoom: 100 });
  });
});
