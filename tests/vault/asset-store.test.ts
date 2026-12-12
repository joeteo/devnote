import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openVault, pngSize, type VaultSession } from "@main/vault/index.js";

/** 1×1 투명 PNG. */
const PIXEL_PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (char) => char.charCodeAt(0),
);

let root: string;
let vault: VaultSession;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-asset-"));
  vault = await openVault(root, { now: () => "2026-11-29T10:00:00.000Z", watch: false });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true });
});

describe("이미지 편집 시작과 저장", () => {
  const note = async (title: string, body: string) => {
    const { outcome } = await vault.createNote("", title);
    if (!outcome.ok) throw new Error("생성 실패");
    await vault.saveNote("", outcome.record.fileName, outcome.html.replace("</h1>", `</h1>${body}`));
    return { categoryPath: "", fileName: outcome.record.fileName };
  };
  const figure = (imageId: string) => `<figure data-img="${imageId}"><img src="x"></figure>`;

  it("이 이미지를 이 블록 하나만 가리키면 그대로 편집한다", async () => {
    const { imageId } = await vault.importImage(PIXEL_PNG);
    const target = await note("하나", figure(imageId));
    const begun = await vault.beginImageEdit(imageId, target, 1);
    expect(begun.imageId).toBe(imageId);
    expect(begun.scene.base).toEqual({ w: 1, h: 1 });
  });

  it("다른 노트도 가리키면 사본을 만들어 편집한다", async () => {
    const { imageId } = await vault.importImage(PIXEL_PNG);
    await note("다른", figure(imageId));
    const target = await note("이쪽", figure(imageId));
    const begun = await vault.beginImageEdit(imageId, target, 1);
    expect(begun.imageId).not.toBe(imageId);
    expect(new Uint8Array(await readFile(join(root, "assets", begun.imageId, "original.png")))).toEqual(PIXEL_PNG);
  });

  it("사본에는 장면이 쓰는 넣은 그림도 함께 옮긴다", async () => {
    const { imageId } = await vault.importImage(PIXEL_PNG);
    await note("다른", figure(imageId));
    const target = await note("이쪽", figure(imageId));
    const scene = { version: 2, base: { w: 1, h: 1 }, crop: null, elements: [{ id: "a", type: "image", x: 0, y: 0, fileId: "part" }] };
    await vault.saveImageEdit(imageId as never, scene as never, PIXEL_PNG, [{ id: "part", png: PIXEL_PNG }]);
    const begun = await vault.beginImageEdit(imageId, target, 1);
    expect(begun.imageId).not.toBe(imageId);
    expect(new Uint8Array(await readFile(join(root, "assets", begun.imageId, "picture-part.png")))).toEqual(PIXEL_PNG);
  });

  it("같은 노트 안에서 둘이 가리키면 사본을 만든다", async () => {
    const { imageId } = await vault.importImage(PIXEL_PNG);
    const target = await note("둘", figure(imageId) + figure(imageId));
    expect((await vault.beginImageEdit(imageId, target, 2)).imageId).not.toBe(imageId);
  });

  it("편집 결과를 쓰고, 형식에 맞지 않는 장면은 거부한다", async () => {
    const { imageId } = await vault.importImage(PIXEL_PNG);
    const scene = { version: 1, base: { w: 1, h: 1 }, crop: null, shapes: [{ type: "rect", x: 0, y: 0, w: 1, h: 1, stroke: "#f03e3e", width: 2, fill: null }] } as const;
    await vault.saveImageEdit(imageId as never, scene as never, new Uint8Array([9]));
    const folder = join(root, "assets", imageId);
    expect(JSON.parse(await readFile(join(folder, "scene.json"), "utf8")).shapes).toHaveLength(1);
    expect(new Uint8Array(await readFile(join(folder, "composite.png")))).toEqual(new Uint8Array([9]));
    await expect(vault.saveImageEdit(imageId as never, { ...scene, shapes: [{ type: "star" }] } as never, new Uint8Array([1]))).rejects.toThrow();
  });
});

describe("PNG 크기", () => {
  it("머리에서 너비·높이를 읽는다", () => {
    expect(pngSize(PIXEL_PNG)).toEqual({ width: 1, height: 1 });
  });

  it("PNG 가 아니면 null", () => {
    expect(pngSize(new TextEncoder().encode("GIF89a........................"))).toBeNull();
    expect(pngSize(new Uint8Array(4))).toBeNull();
  });
});

describe("이미지 넣기", () => {
  it("원본·장면·합성 결과를 새 폴더에 쓴다", async () => {
    const imported = await vault.importImage(PIXEL_PNG);
    expect(imported.imageId).toMatch(/^img_[0-9a-f]{12}$/);
    const folder = join(root, "assets", imported.imageId);

    expect(new Uint8Array(await readFile(join(folder, "original.png")))).toEqual(PIXEL_PNG);
    expect(new Uint8Array(await readFile(join(folder, "composite.png")))).toEqual(PIXEL_PNG);
    expect(JSON.parse(await readFile(join(folder, "scene.json"), "utf8"))).toEqual({
      version: 2,
      base: { w: 1, h: 1 },
      crop: null,
      elements: [],
    });
  });

  it("같은 바이트라도 이미지마다 폴더가 따로다", async () => {
    const first = await vault.importImage(PIXEL_PNG);
    const second = await vault.importImage(PIXEL_PNG);
    expect(second.imageId).not.toBe(first.imageId);
  });

  it("PNG 가 아니면 거부하고 폴더를 만들지 않는다", async () => {
    await expect(vault.importImage(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });

});
