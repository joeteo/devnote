import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { net, protocol } from "electron";
import { ASSET_SCHEME } from "@shared/ipc/contract.js";
import { IMAGE_ID_PATTERN } from "@shared/schema/index.js";
import { PICTURE_ID_PATTERN } from "@shared/scene/index.js";
import { COMPOSITE_FILE, ORIGINAL_FILE, assetFile, toLongPath, type VaultLayout } from "@main/vault/index.js";
import type { ImageId } from "@shared/vault-model/index.js";

const SERVED_FILES = new Set<string>([COMPOSITE_FILE, ORIGINAL_FILE]);

/** app ready 전에 불러야 한다. fetch·canvas 에서 쓸 수 있는 안전한 주소로 등록한다. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  ]);
}

const notFound = (): Response => new Response(null, { status: 404 });

/**
 * `devnote-asset://<이미지 ID>/<파일>` 을 지금 열린 Vault 의 이미지 폴더에서 읽어 준다(원본·합성·넣은 그림). 그 밖의 경로는 거부한다.
 * 창을 만들기 전에 불러야 한다. 창이 페이지를 연 뒤에 등록한 처리기는 그 창이 모른다(설계서 12.2절).
 */
export function serveAssets(layoutOf: () => VaultLayout | null): () => void {
  protocol.handle(ASSET_SCHEME, async (request) => {
    const layout = layoutOf();
    if (layout === null) return notFound();
    const url = new URL(request.url);
    const imageId = url.hostname;
    const fileName = url.pathname.slice(1);
    const picture = /^picture-(.+)\.png$/.exec(fileName)?.[1];
    const served = SERVED_FILES.has(fileName) || (picture !== undefined && PICTURE_ID_PATTERN.test(picture));
    if (!IMAGE_ID_PATTERN.test(imageId) || !served) return notFound();
    const path = assetFile(layout, imageId as ImageId, fileName as typeof COMPOSITE_FILE);
    if (!existsSync(toLongPath(path))) return notFound();
    const response = await net.fetch(pathToFileURL(path).href);
    // 편집기가 원본을 캔버스에 그리려면 CORS 가 열려 있어야 한다. 편집하면 바뀌므로 캐시하지 않는다.
    return new Response(response.body, {
      status: response.status,
      headers: { "content-type": "image/png", "access-control-allow-origin": "*", "cache-control": "no-cache" },
    });
  });
  return () => protocol.unhandle(ASSET_SCHEME);
}
