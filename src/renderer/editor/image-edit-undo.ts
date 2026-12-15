import type { Editor } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { assetUrl } from "@shared/ipc/contract.js";
import { serializeScene, type Scene } from "@shared/scene/index.js";
import { reportError, reportNotice } from "../shell/notice-store.js";
import { bumpImageVersion } from "./asset-versions.js";
import { editorText } from "./messages/index.js";
import { renderScene } from "./scene-render.js";

/** 노트 파일의 자리. 편집을 그 노트의 버전 기록에 남길 때 쓴다 */
export interface NoteLocation {
  readonly categoryPath: string;
  readonly fileName: string;
}

/**
 * 이미지 편집을 노트 되돌리기의 한 단계로 만든다(설계서 5.6).
 * 이미지 블록의 저장되지 않는 속성 sceneRevision 이 그 이미지의 몇 번째 판을 보이는지 가리킨다. 편집을 마치면 새 판을 그 속성에 적고,
 * 되돌리기·다시 하기로 속성이 바뀌면 그 판의 장면과 합성 그림을 파일에 다시 쓴다. 판은 노트를 연 동안만 기억한다.
 * 합성 그림을 판마다 들고 있어 되돌릴 때 다시 그리지 않는다(큰 그림은 다시 그리기가 수백 ms 다).
 */
export interface ImageRevision {
  readonly scene: Scene;
  /** 합성 그림. 읽지 못했으면 null 이고, 그 판으로 돌아갈 때 다시 그린다 */
  readonly png: Uint8Array | null;
}


/** 파일에서 다시 읽는 본문에 판을 적는 속성. figure.ts 의 sceneRevision 이 읽는다 */
const SCENE_REVISION_ATTRIBUTE = "data-scene-revision";

export class ImageEditUndo {
  /** 이미지 ID → 판들. 0 은 이 노트에서 처음 편집하기 전 */
  private readonly revisions = new Map<string, ImageRevision[]>();
  /** 이미지 ID → 파일에 있는 판 */
  private readonly applied = new Map<string, number>();
  /** 이미지마다 파일 쓰기를 차례로 한다 */
  private readonly queues = new Map<string, Promise<void>>();

  constructor(private readonly noteLocation: () => NoteLocation | null) {}

  /** 편집을 저장했다. 이미지 블록에 적을 새 판을 돌려준다. 되돌린 뒤 편집하면 그 뒤의 판은 버린다(다시 하기 기록도 사라진다) */
  /** 이 이미지의 판을 기억하고 있는지. 아니면 record 에 편집 전 판을 넘겨야 한다 */
  tracks(imageId: string): boolean {
    return this.applied.has(imageId);
  }

  record(imageId: string, before: ImageRevision, after: ImageRevision): number {
    const current = this.applied.get(imageId);
    const kept = current === undefined ? [before] : (this.revisions.get(imageId) ?? [before]).slice(0, current + 1);
    const next = [...kept, after];
    this.revisions.set(imageId, next);
    this.applied.set(imageId, next.length - 1);
    return next.length - 1;
  }

  /** 문서의 이미지 블록이 가리키는 판이 파일과 다르면(되돌리기·다시 하기) 그 판으로 바꾼다 */
  sync(doc: PmNode): void {
    if (this.revisions.size === 0) return;
    doc.descendants((node) => {
      if (node.type.name !== "figure") return true;
      const imageId = node.attrs["imageId"] as string;
      const scenes = this.revisions.get(imageId);
      if (scenes === undefined) return false;
      const revision = (node.attrs["sceneRevision"] as number | null) ?? 0;
      const from = this.applied.get(imageId) ?? 0;
      if (revision !== from && scenes[revision] !== undefined) this.apply(imageId, scenes, from, revision);
      return false;
    });
  }

  private apply(imageId: string, scenes: readonly ImageRevision[], from: number, to: number): void {
    this.applied.set(imageId, to);
    const run = async (): Promise<void> => {
      const expected = scenes[from];
      const onDisk = await window.devnote.vault.readScene(imageId);
      // 그사이 바깥(AI 등)에서 고쳤으면 덮어쓰지 않고 이 이미지의 판을 잊는다
      if (expected === undefined || serializeScene(onDisk) !== serializeScene(expected.scene)) {
        this.forget(imageId);
        reportNotice({ level: "warn", text: editorText().imageEditCannotUndo });
        return;
      }
      const target = scenes[to];
      if (target === undefined) return;
      await window.devnote.vault.saveImageEdit(imageId, target.scene, target.png ?? (await renderScene(imageId, target.scene)), [], this.noteLocation());
      bumpImageVersion(imageId);
    };
    const queued = (this.queues.get(imageId) ?? Promise.resolve()).then(run).catch((cause: unknown) => {
      this.forget(imageId);
      reportError(editorText().imageEditUndoFailed, cause);
    });
    this.queues.set(imageId, queued);
  }

  /** 노트를 파일에서 다시 읽을 때 본문에 지금 판을 적는다. 적지 않으면 편집 전 판으로 되돌린 것이 된다 */
  withRevisions(bodyHtml: string): string {
    return bodyHtml.replace(/data-img="(img_[0-9a-f]{12})"/g, (attribute, imageId: string) => {
      const revision = this.applied.get(imageId);
      return revision === undefined ? attribute : `${attribute} ${SCENE_REVISION_ATTRIBUTE}="${revision}"`;
    });
  }

  /** 이 이미지의 판을 잊는다. 버전 기록에서 그림을 되돌리면 앞의 판으로 돌아갈 수 없다 */
  forget(imageId: string): void {
    this.revisions.delete(imageId);
    this.applied.delete(imageId);
  }
}

/** 지금 파일에 있는 합성 그림. 읽지 못하면 null */
export async function readComposite(imageId: string): Promise<Uint8Array | null> {
  try {
    const response = await fetch(assetUrl(imageId, "composite.png"), { cache: "no-store" });
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** 편집기가 살아 있는 동안 문서가 바뀔 때마다 판을 맞춘다. 해제 함수를 돌려준다 */
export function followImageRevisions(editor: Editor, undo: ImageEditUndo): () => void {
  const onTransaction = ({ transaction }: { transaction: { docChanged: boolean; doc: PmNode } }): void => {
    if (transaction.docChanged) undo.sync(transaction.doc);
  };
  editor.on("transaction", onTransaction);
  return () => {
    editor.off("transaction", onTransaction);
  };
}
