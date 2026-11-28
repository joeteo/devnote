import { describe, expect, it } from "vitest";
import {
  buildNoteLink,
  createImageId,
  createNoteId,
  parseNoteLink,
} from "@shared/vault-model/index.js";
import { IMAGE_ID_PATTERN, NOTE_ID_PATTERN } from "@shared/schema/index.js";

describe("ID 생성", () => {
  it("노트 ID 가 스키마 패턴과 맞는다", () => {
    for (let index = 0; index < 50; index += 1) {
      expect(createNoteId()).toMatch(NOTE_ID_PATTERN);
    }
  });

  it("이미지 ID 가 스키마 패턴과 맞는다", () => {
    for (let index = 0; index < 50; index += 1) {
      expect(createImageId()).toMatch(IMAGE_ID_PATTERN);
    }
  });

  it("연속 생성에서 중복이 나지 않는다", () => {
    const ids = new Set(Array.from({ length: 2000 }, createNoteId));
    expect(ids.size).toBe(2000);
  });
});

describe("노트 링크", () => {
  it("링크를 만들고 다시 읽는다", () => {
    const id = createNoteId();
    expect(parseNoteLink(buildNoteLink(id))).toBe(id);
  });

  it("다른 형식의 링크는 받지 않는다", () => {
    expect(parseNoteLink("https://example.com")).toBeNull();
    expect(parseNoteLink("note://nope")).toBeNull();
    expect(parseNoteLink("note://n_7f3a9c")).toBeNull();
    expect(parseNoteLink("")).toBeNull();
  });
});
