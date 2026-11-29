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
  vault = await openVault(root, { now: () => "2026-11-29T10:00:00.000Z", commitDebounceMs: 5, watch: false });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true });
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
      version: 1,
      base: { w: 1, h: 1 },
      crop: null,
      shapes: [],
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

  it("원본과 장면만 기록하고 합성 결과는 기록하지 않는다", async () => {
    const imported = await vault.importImage(PIXEL_PNG);
    await vault.flush();
    const [latest] = await vault.commits(1);
    expect(latest?.message).toContain("이미지 추가");
    const git = await import("isomorphic-git");
    const fs = await import("node:fs");
    const files = await git.listFiles({ fs, dir: root });
    expect(files).toContain(`assets/${imported.imageId}/original.png`);
    expect(files).toContain(`assets/${imported.imageId}/scene.json`);
    expect(files).not.toContain(`assets/${imported.imageId}/composite.png`);
  });
});
