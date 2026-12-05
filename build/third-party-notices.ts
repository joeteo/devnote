import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";
import { LICENSE_BUNDLE_FILE, type LicenseBundle, type ThirdPartyEntry, type ThirdPartyNotices } from "../src/shared/third-party-notices";

/**
 * 앱에 들어가는 라이브러리의 라이선스 고지를 모은다. package.json 의 dependencies 에서 시작해 의존성을 끝까지 따라가고,
 * 패키지 안의 전문 파일을 읽는다. 전문이 없는 패키지와 npm 밖에서 들어가는 것(Electron, 이미지 편집기 글꼴)은 licenses/ 에 둔다.
 * 전문을 찾지 못한 패키지가 있으면 빌드를 멈춘다 — 고지가 빠진 채 배포되지 않게.
 */
interface LicenseIndex {
  readonly packages: Record<string, string>;
  readonly bundled: readonly { readonly name: string; readonly license: string; readonly file: string }[];
}

interface PackageJson {
  readonly name: string;
  readonly version: string;
  readonly license?: string | { readonly type: string };
  readonly licenses?: readonly ({ readonly type: string } | string)[];
  readonly dependencies?: Record<string, string>;
  readonly optionalDependencies?: Record<string, string>;
}

const LICENSE_FILE = /^(licen[cs]e|copying)/i;

export function collectThirdPartyNotices(root: string): { readonly notices: ThirdPartyNotices; readonly missing: readonly string[] } {
  const index = JSON.parse(readFileSync(join(root, "licenses", "index.json"), "utf8")) as LicenseIndex;
  const texts: string[] = [];
  const textIndex = new Map<string, number>();
  const addText = (text: string): number => {
    const normalized = text.replace(/\r\n/g, "\n").trim();
    let at = textIndex.get(normalized);
    if (at === undefined) {
      at = texts.length;
      texts.push(normalized);
      textIndex.set(normalized, at);
    }
    return at;
  };
  const readLicenseFile = (file: string): string => readFileSync(join(root, "licenses", file), "utf8");

  const entries: ThirdPartyEntry[] = [];
  const missing: string[] = [];
  const visited = new Set<string>();

  const visit = (name: string, from: string): void => {
    const manifest = findPackage(name, from);
    if (manifest === null) return; // 깔리지 않은 선택 의존성
    const dir = dirname(manifest);
    if (visited.has(dir)) return;
    visited.add(dir);
    const pkg = JSON.parse(readFileSync(manifest, "utf8")) as PackageJson;
    const text = licenseTextIn(dir) ?? licenseFromIndex(pkg.name);
    if (text === null) missing.push(`${pkg.name}@${pkg.version}`);
    else entries.push({ name: pkg.name, version: pkg.version, license: licenseName(pkg), text: addText(text) });
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) visit(dep, dir);
  };

  const licenseFromIndex = (name: string): string | null => {
    const found = Object.entries(index.packages).find(([pattern]) =>
      pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : pattern === name,
    );
    return found === undefined ? null : readLicenseFile(found[1]);
  };

  const app = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as PackageJson;
  for (const dep of Object.keys(app.dependencies ?? {})) visit(dep, root);
  for (const item of index.bundled) entries.push({ name: item.name, license: item.license, text: addText(readLicenseFile(item.file)) });

  // 같은 패키지의 여러 판은 판마다 한 줄씩 둔다
  const unique = new Map(entries.map((entry) => [`${entry.name}@${entry.version ?? ""}`, entry]));
  const sorted = [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
  return { notices: { texts, entries: sorted }, missing };
}

/** Node 의 모듈 찾기처럼 from 에서 위로 node_modules 를 찾는다 */
function findPackage(name: string, from: string): string | null {
  let dir = from;
  for (;;) {
    const manifest = join(dir, "node_modules", name, "package.json");
    if (existsSync(manifest)) return manifest;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function licenseTextIn(dir: string): string | null {
  const file = readdirSync(dir).find((name) => LICENSE_FILE.test(name));
  return file === undefined ? null : readFileSync(join(dir, file), "utf8");
}

function licenseName(pkg: PackageJson): string {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license !== undefined) return pkg.license.type;
  const names = (pkg.licenses ?? []).map((item) => (typeof item === "string" ? item : item.type));
  return names.length > 0 ? names.join(" OR ") : "MIT"; // 이름이 비어 있는 패키지(khroma)는 전문이 MIT 다
}

/** main 빌드에 붙인다. DevNote 의 LICENSE 와 서드파티 고지를 out/main/licenses.json 으로 낸다 */
export function thirdPartyNotices(): Plugin {
  return {
    name: "devnote-third-party-notices",
    generateBundle() {
      const { notices, missing } = collectThirdPartyNotices(process.cwd());
      if (missing.length > 0) {
        this.error(`라이선스 전문을 찾지 못한 패키지가 있습니다. licenses/ 에 넣고 index.json 에 적으세요: ${missing.join(", ")}`);
      }
      const bundle: LicenseBundle = { app: readFileSync(join(process.cwd(), "LICENSE"), "utf8"), thirdParty: notices };
      this.emitFile({ type: "asset", fileName: LICENSE_BUNDLE_FILE, source: JSON.stringify(bundle) });
    },
  };
}
