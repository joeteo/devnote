import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { net, protocol } from "electron";
import { ASSET_SCHEME } from "@shared/ipc/contract.js";
import { IMAGE_ID_PATTERN } from "@shared/schema/index.js";
import { COMPOSITE_FILE, ORIGINAL_FILE, assetFile, toLongPath, type VaultLayout } from "@main/vault/index.js";
import type { ImageId } from "@shared/vault-model/index.js";

const SERVED_FILES = new Set<string>([COMPOSITE_FILE, ORIGINAL_FILE]);

/** app ready 전에 불러야 한다. fetch·canvas 에서 쓸 수 있는 안전한 주소로 등록한다. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

const notFound = (): Response => new Response(null, { status: 404 });

/** `devnote-asset://<이미지 ID>/<파일>` 을 Vault 의 이미지 폴더에서 읽어 준다. 그 밖의 경로는 거부한다. */
export function serveAssets(layout: VaultLayout): () => void {
  protocol.handle(ASSET_SCHEME, (request) => {
    const url = new URL(request.url);
    const imageId = url.hostname;
    const fileName = url.pathname.slice(1);
    if (!IMAGE_ID_PATTERN.test(imageId) || !SERVED_FILES.has(fileName)) return notFound();
    const path = assetFile(layout, imageId as ImageId, fileName as typeof COMPOSITE_FILE);
    if (!existsSync(toLongPath(path))) return notFound();
    return net.fetch(pathToFileURL(path).href);
  });
  return () => protocol.unhandle(ASSET_SCHEME);
}
