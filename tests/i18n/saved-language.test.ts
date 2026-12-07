import { describe, expect, it } from "vitest";
import { normalizeAppSettings, upgradeSavedSettings } from "../../src/shared/app-settings.js";

describe("upgradeSavedSettings", () => {
  it("언어가 없는 0.1 판 설정은 한국어로 이어 간다", () => {
    expect(normalizeAppSettings(upgradeSavedSettings({ theme: "dark", vaultPath: "C:\\notes" })).language).toBe("ko");
  });

  it("고른 언어와 아직 고르지 않은 상태는 그대로 둔다", () => {
    expect(normalizeAppSettings(upgradeSavedSettings({ language: "en" })).language).toBe("en");
    expect(normalizeAppSettings(upgradeSavedSettings({ language: null })).language).toBeNull();
  });
});
