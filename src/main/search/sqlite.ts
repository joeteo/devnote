import { createRequire } from "node:module";

/**
 * Node 내장 SQLite. Vite 5 는 node:sqlite 를 내장 모듈로 알아보지 못하고 "sqlite" 파일을 찾으므로
 * 번들러를 거치지 않는 require 로 불러온다. Electron 45(Node 24)와 Vitest(Node 24)가 같은 SQLite 를 쓴다.
 */
const require = createRequire(import.meta.url);
export const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
export type DatabaseSync = import("node:sqlite").DatabaseSync;
