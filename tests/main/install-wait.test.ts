import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: {}, Notification: class {} }));

const { firstProcessId, updaterCacheDirName } = await import("../../src/main/update/install-wait.js");

describe("업데이트 설치 중 다시 켜기", () => {
  it("app-update.yml 에서 내려받기 폴더 이름을 읽는다", () => {
    expect(updaterCacheDirName("owner: joeteo\nrepo: devnote\nprovider: github\nupdaterCacheDirName: devnote-updater\n")).toBe("devnote-updater");
    expect(updaterCacheDirName("updaterCacheDirName: 'devnote-updater'")).toBe("devnote-updater");
    expect(updaterCacheDirName("provider: github\n")).toBeNull();
  });

  it("tasklist CSV 에서 프로세스 ID 를 읽고, 없다는 안내 줄이면 null", () => {
    expect(firstProcessId('"DevNote-0.2.4-windows-x64-setup.exe","12345","Console","1","143,220 K"\r\n')).toBe(12345);
    expect(firstProcessId("정보: 지정된 조건에 맞는 작업이 실행되고 있지 않습니다.\r\n")).toBeNull();
  });
});
