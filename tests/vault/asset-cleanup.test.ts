import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVersionStore, openVault, trashUnusedAssets, type TrashItem, type VaultSession } from "@main/vault/index.js";

// 실제 디스크·검색 색인을 쓰는 통합 시험이라 PC 가 바쁘면 기본 5초를 넘을 수 있다
vi.setConfig({ testTimeout: 30_000 });

/** 1×1 투명 PNG. */
const PIXEL_PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (char) =>
  char.charCodeAt(0),
);
const LONG_AGO = new Date("2020-01-01T00:00:00.000Z");

let root: string;
let vault: VaultSession;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "devnote-asset-cleanup-"));
  vault = await openVault(root, { watch: false });
});

afterEach(async () => {
  await vault.close();
  await rm(root, { recursive: true, force: true });
});

const folderOf = (imageId: string): string => join(root, "assets", imageId);

/** 이미지 폴더와 그 안 파일을 오래전에 고친 것으로 만든다 */
async function age(imageId: string): Promise<void> {
  for (const name of await readdir(folderOf(imageId))) await utimes(join(folderOf(imageId), name), LONG_AGO, LONG_AGO);
  await utimes(folderOf(imageId), LONG_AGO, LONG_AGO);
}

async function oldImage(): Promise<string> {
  const { imageId } = await vault.importImage(PIXEL_PNG);
  await age(imageId);
  return imageId;
}

const figure = (imageId: string): string => `<figure data-img="${imageId}"><img src="x"></figure>`;

async function noteShowing(title: string, imageId: string) {
  const { outcome } = await vault.createNote("", title);
  if (!outcome.ok) throw new Error("생성 실패");
  const html = outcome.html.replace("</h1>", `</h1>${figure(imageId)}`);
  await vault.saveNote("", outcome.record.fileName, html);
  return { ...outcome.record, html };
}

/** 열린 Vault 그대로 정리를 한 번 돌리고, OS 휴지통으로 보낸 경로를 돌려준다 */
async function clean(trash: TrashItem = async () => undefined): Promise<string[]> {
  const sent: string[] = [];
  await trashUnusedAssets(
    vault.layout,
    createVersionStore(vault.layout),
    async (path) => {
      sent.push(path);
      await trash(path);
    },
    new Date(),
  );
  return sent;
}

describe("안 쓰는 이미지 폴더 정리", () => {
  it("지금 노트·휴지통 노트·버전 기록 어디서도 가리키지 않고 7일 넘게 손대지 않은 폴더만 OS 휴지통으로 보낸다", async () => {
    const shown = await oldImage();
    await noteShowing("보이는 그림", shown);

    const inTrash = await oldImage();
    const trashed = await noteShowing("지운 노트", inTrash);
    await vault.trashNote("", trashed.fileName);

    const inVersion = await oldImage();
    const edited = await noteShowing("그림을 뺀 노트", inVersion);
    await createVersionStore(vault.layout).snapshot(edited.id, edited.html, "user");
    await vault.saveNote("", edited.fileName, edited.html.replace(figure(inVersion), "<p>그림 없음</p>"));

    const recent = (await vault.importImage(PIXEL_PNG)).imageId;
    const unused = await oldImage();

    expect(await clean()).toEqual([folderOf(unused)]);
  });

  it("폴더 안 파일 하나라도 7일 안에 고쳤으면 둔다", async () => {
    const touched = await oldImage();
    await utimes(join(folderOf(touched), "scene.json"), new Date(), new Date());
    const unused = await oldImage();

    expect(await clean()).toEqual([folderOf(unused)]);
  });

  it("하나를 보내지 못해도 나머지는 보내고, 못 보낸 폴더는 그대로 남는다", async () => {
    const stuck = await oldImage();
    const fine = await oldImage();

    const attempted = await clean(async (path) => {
      if (path === folderOf(stuck)) throw new Error("경로가 너무 길다");
      await rm(path, { recursive: true });
    });
    expect(attempted.sort()).toEqual([folderOf(stuck), folderOf(fine)].sort());
    expect(existsSync(folderOf(stuck))).toBe(true);
    expect(existsSync(folderOf(fine))).toBe(false);
  });

  it("노트를 하나라도 읽지 못하면 아무것도 보내지 않는다", async () => {
    await oldImage();
    const broken = {
      async *allContents(): AsyncIterable<string> {
        throw new Error("깨진 버전 파일");
      },
      async *allScenes() {},
    };
    const sent: string[] = [];
    await expect(trashUnusedAssets(vault.layout, broken, async (path) => void sent.push(path), new Date())).rejects.toThrow();
    expect(sent).toEqual([]);
  });

  it("앱이 Vault 를 열 때 정리한다. 정리를 켜지 않은 세션(MCP)은 건드리지 않는다", async () => {
    const unused = await oldImage();
    const sent: string[] = [];
    await vault.close();
    vault = await openVault(root, {
      watch: false,
      trash: async (path) => void sent.push(path),
    });
    await vault.close();
    vault = await openVault(root, {
      watch: false,
      trash: async (path) => void sent.push(path),
      housekeeping: true,
    });
    await expect.poll(() => sent).toEqual([folderOf(unused)]);
  });

  it("쓰고 있는 이미지에서 장면이 가리키지 않는 넣은 그림 파일은 7일이 지나면 보내고, 장면이 쓰는 그림은 둔다", async () => {
    const imageId = await oldImage();
    await noteShowing("그림 넣은 노트", imageId);
    const scene = { version: 2, base: { w: 1, h: 1 }, crop: null, elements: [{ id: "a", type: "image", x: 0, y: 0, fileId: "kept" }] };
    await vault.saveImageEdit(imageId as never, scene as never, PIXEL_PNG, [
      { id: "kept", png: PIXEL_PNG },
      { id: "stale", png: PIXEL_PNG },
      { id: "fresh", png: PIXEL_PNG },
    ]);
    await age(imageId);
    await utimes(join(folderOf(imageId), "picture-fresh.png"), new Date(), new Date());
    expect(await clean()).toEqual([join(folderOf(imageId), "picture-stale.png")]);
  });

  it("버전 기록의 장면이 쓰는 넣은 그림은 지금 장면이 쓰지 않아도 둔다", async () => {
    const imageId = await oldImage();
    const note = await noteShowing("그림을 뺀 캔버스", imageId);
    const scene = (fileId: string) => ({ version: 2, base: { w: 1, h: 1 }, crop: null, elements: [{ id: "a", type: "image", x: 0, y: 0, fileId }] });
    await vault.saveImageEdit(imageId as never, scene("before") as never, PIXEL_PNG, [{ id: "before", png: PIXEL_PNG }]);
    await createVersionStore(vault.layout).snapshot(note.id, note.html, "user");
    await vault.saveImageEdit(imageId as never, scene("after") as never, PIXEL_PNG, [{ id: "after", png: PIXEL_PNG }, { id: "stale", png: PIXEL_PNG }]);
    await age(imageId);
    expect(await clean()).toEqual([join(folderOf(imageId), "picture-stale.png")]);
  });
});
