import { describe, expect, it } from "vitest";
import {
  absoluteFileOf,
  fileLinkHref,
  fileLinkOf,
  fileNameOf,
  filePathFromInput,
  fileUrlOf,
  isFileLinkHref,
  isValidFileLink,
} from "../../src/shared/vault-model/index.js";

describe("파일 링크 경로", () => {
  it("붙인 경로를 알아본다(따옴표·공백·file 주소·UNC·macOS)", () => {
    expect(filePathFromInput("C:\\Program Files\\x.pdf")).toBe("C:\\Program Files\\x.pdf");
    expect(filePathFromInput('"D:\\HW\\회로도 v2.pdf"')).toBe("D:\\HW\\회로도 v2.pdf");
    expect(filePathFromInput("\\\\nas\\share\\a.pdf")).toBe("\\\\nas\\share\\a.pdf");
    expect(filePathFromInput("/Users/me/a b.pdf")).toBe("/Users/me/a b.pdf");
    expect(filePathFromInput("file:///D:/HW/%ED%9A%8C%EB%A1%9C%EB%8F%84%20v2.pdf")).toBe("D:\\HW\\회로도 v2.pdf");
    expect(filePathFromInput("file://nas/share/a.pdf")).toBe("\\\\nas\\share\\a.pdf");
    expect(filePathFromInput("file:///home/me/a.txt")).toBe("/home/me/a.txt");
    expect(filePathFromInput("D:\\HW\\")).toBe("D:\\HW");
    expect(filePathFromInput("Docker 설치")).toBeNull();
    expect(filePathFromInput("https://a.com")).toBeNull();
    expect(filePathFromInput("//evil.com/x")).toBeNull();
  });

  it("Vault 안은 루트 기준 상대 경로, 밖은 절대 경로로 적는다", () => {
    expect(fileLinkOf("E:\\vault\\datasheets\\a.pdf", "E:\\Vault")).toBe("datasheets/a.pdf");
    expect(fileLinkOf("E:\\vault2\\a.pdf", "E:\\vault")).toBe("E:\\vault2\\a.pdf");
    expect(fileLinkOf("/home/me/v/a.pdf", "/home/me/v")).toBe("a.pdf");
    expect(fileLinkOf("/home/me/V/a.pdf", "/home/me/v")).toBe("/home/me/V/a.pdf");
    expect(absoluteFileOf("datasheets/a.pdf", "E:\\vault")).toBe("E:\\vault\\datasheets\\a.pdf");
    expect(absoluteFileOf("a.pdf", "/home/me/v")).toBe("/home/me/v/a.pdf");
  });

  it("href 는 노트 파일 기준 상대 경로나 file 주소다", () => {
    expect(fileLinkHref("datasheets/STM32 F4.pdf", "hw/mcu")).toBe("../../../datasheets/STM32%20F4.pdf");
    expect(fileLinkHref("D:\\HW\\회로도 v2.pdf", "")).toBe("file:///D:/HW/%ED%9A%8C%EB%A1%9C%EB%8F%84%20v2.pdf");
    expect(fileUrlOf("\\\\nas\\share\\a b.pdf")).toBe("file://nas/share/a%20b.pdf");
    expect(fileUrlOf("/home/me/a.txt")).toBe("file:///home/me/a.txt");
  });

  it("저장 형식이 받는 값만 받는다", () => {
    expect(isValidFileLink("datasheets/a.pdf")).toBe(true);
    expect(isValidFileLink("C:\\a.pdf")).toBe(true);
    expect(isValidFileLink("../a.pdf")).toBe(false);
    expect(isValidFileLink("a\\b.pdf")).toBe(false);
    expect(isValidFileLink("")).toBe(false);
    expect(isFileLinkHref("../../a.pdf")).toBe(true);
    expect(isFileLinkHref("file:///C:/a.pdf")).toBe(true);
    expect(isFileLinkHref("javascript:alert(1)")).toBe(false);
    expect(isFileLinkHref("//evil.com/a")).toBe(false);
    expect(fileNameOf("D:\\HW\\회로도 v2.pdf")).toBe("회로도 v2.pdf");
    expect(fileNameOf("/a/b/")).toBe("b");
  });
});
