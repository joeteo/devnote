import { describe, expect, it, vi } from "vitest";
import { normalizeAppSettings } from "../../src/shared/app-settings.js";

vi.mock("electron", () => ({ app: {} }));
vi.mock("@main/app-settings.js", () => ({ appSettings: () => ({}), updateAppSettings: async () => ({}) }));

const { countOtherCopies, parseProcessList } = await import("../../src/main/update/running-copies.js");
const { versionAtLeast } = await import("../../src/main/update/deferred-update.js");

const EXE = "C:\\Users\\조\\AppData\\Local\\Programs\\DevNote\\DevNote.exe";
const self = { pid: 100, executable: EXE };
const entry = (ProcessId: number, ParentProcessId: number, ExecutablePath: string | null, CommandLine: string | null = null) => ({ ProcessId, ParentProcessId, ExecutablePath, CommandLine });

describe("떠 있는 다른 DevNote 세기", () => {
  it("ConvertTo-Json 은 하나면 객체, 여럿이면 배열, 없으면 빈 출력이다", () => {
    expect(parseProcessList("")).toEqual([]);
    expect(parseProcessList("  \r\n")).toEqual([]);
    expect(parseProcessList(JSON.stringify(entry(1, 2, EXE)))).toHaveLength(1);
    expect(parseProcessList(JSON.stringify([entry(1, 2, EXE), entry(3, 4, EXE)]))).toHaveLength(2);
  });

  it("자기와 자기 자식은 빼고 MCP 를 따로 센다", () => {
    const entries = [
      entry(100, 1, EXE),
      entry(101, 100, EXE, `"${EXE}" --type=renderer`),
      entry(102, 100, EXE, `"${EXE}" --type=gpu-process`),
      entry(200, 50, EXE, `"${EXE}" C:\\...\\resources\\app.asar\\out\\main\\mcp.js`),
      entry(300, 60, EXE),
    ];
    expect(countOtherCopies(entries, self)).toEqual({ total: 2, mcp: 1 });
  });

  it("경로는 대소문자를 가리지 않고, 다른 폴더의 같은 이름과 경로를 모르는 것은 세지 않는다", () => {
    const entries = [
      entry(200, 50, EXE.toUpperCase()),
      entry(201, 50, "C:\\Other\\DevNote\\DevNote.exe"),
      entry(202, 50, "C:\\Users\\조\\AppData\\Local\\Programs\\DevNote2\\DevNote.exe"),
      entry(203, 50, null),
    ];
    expect(countOtherCopies(entries, self)).toEqual({ total: 1, mcp: 0 });
  });
});

describe("미룬 업데이트", () => {
  it("숫자 버전으로 비교한다", () => {
    expect(versionAtLeast("0.2.5", "0.2.5")).toBe(true);
    expect(versionAtLeast("0.2.10", "0.2.9")).toBe(true);
    expect(versionAtLeast("0.2.4", "0.2.5")).toBe(false);
    expect(versionAtLeast("1.0.0", "0.9.9")).toBe(true);
    expect(versionAtLeast("0.2.5-image-marks", "0.2.5")).toBe(true);
  });

  it("설정에 미룬 판이 없으면 null, 틀린 값은 버린다", () => {
    expect(normalizeAppSettings({}).updateDeferredVersion).toBeNull();
    expect(normalizeAppSettings({ updateDeferredVersion: "0.2.5" }).updateDeferredVersion).toBe("0.2.5");
    expect(normalizeAppSettings({ updateDeferredVersion: "latest" }).updateDeferredVersion).toBeNull();
  });
});
