import { readFileSync } from "node:fs";

/**
 * GitHub 릴리스 설명을 release-notes/<버전>/<언어>.md 로 만든다(설계서 13.1절). 앱의 새 기능 안내와 같은 글이다.
 * node scripts/release-notes.mjs > notes.md 뒤 gh release edit vX.Y.Z --notes-file notes.md
 */
const root = new URL("..", import.meta.url);
const version = JSON.parse(readFileSync(new URL("package.json", root), "utf8")).version;
const notes = (locale) => readFileSync(new URL(`release-notes/${version}/${locale}.md`, root), "utf8").trim();

process.stdout.write(`## What's new

${notes("en")}

<details><summary>한국어</summary>

${notes("ko")}
- \`.zip\`·\`.yml\`·\`.blockmap\` 은 앱 안 업데이트용이라 받지 않아도 됩니다.

</details>

## Which file to download

| OS | File |
|---|---|
| Windows 10 / 11 | \`DevNote-${version}-windows-x64-setup.exe\` |
| macOS, Apple silicon (M1 and later) | \`DevNote-${version}-macos-arm64.dmg\` |
| macOS, Intel | \`DevNote-${version}-macos-x64.dmg\` |
| Linux (any distribution) | \`DevNote-${version}-linux-x86_64.AppImage\` |
| Linux (Ubuntu / Debian) | \`DevNote-${version}-linux-amd64.deb\` |

The \`.zip\`, \`.yml\` and \`.blockmap\` files are used by the in-app updater; you do not need to download them. For first launch on macOS, see the [0.1.2 release](https://github.com/joeteo/devnote/releases/tag/v0.1.2).
`);
