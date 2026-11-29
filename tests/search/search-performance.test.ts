import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { layoutOf } from "@main/vault/index.js";
import { startSearchService } from "@main/search/search-service.js";

/**
 * 설계서 6.4절 성능 목표: 노트 5,000개, 쿼리 응답 50ms 이내. 2글자(LIKE) 응답 시간은 재서 기록한다.
 * 느려서 평소에는 건너뛴다. PERF=1 npx vitest run tests/search/search-performance.test.ts
 */
const NOTES = 5000;
const WORDS = (
  "클럭 타이밍 레지스터 인터럽트 버스 전원 리셋 펌웨어 부트로더 드라이버 설정 확인 문제 해결 측정 파형 " +
  "전압 전류 슬레이브 마스터 주소 데이터시트 패널 터치 디스플레이 메모리 스택 힙 태스크 큐 세마포어 " +
  "커널 빌드 링커 컴파일러 디버거 브레이크포인트 로그 출력 입력 상태 초기화 지연 대기 응답 요청 오류 경고"
).split(" ");
const CODE = "i2c_write(addr, buf, len); HAL_Delay(10); if (status != HAL_OK) { retry++; } uint8_t reg = 0x3A;";

function sentence(seed: number): string {
  let value = seed;
  const words: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    value = (value * 1103515245 + 12345) % 2147483648;
    words.push(WORDS[value % WORDS.length] ?? "");
  }
  return words.join(" ") + "다.";
}

function noteHtml(n: number): string {
  const paragraphs = Array.from({ length: 30 }, (_, i) => `<p>${sentence(n * 100 + i)}</p>`).join("");
  const special = n === 4321 ? "<p>클럭타이밍문제를 찾았다</p>" : "";
  return (
    `<!-- devnote v1 -->\n<article data-id="n_${n.toString(16).padStart(12, "0")}" data-created="2026-11-29T00:00:00.000Z">` +
    `<h1>노트 ${n} ${WORDS[n % WORDS.length]}</h1>${special}${paragraphs}<pre><code data-lang="c">${CODE}</code></pre></article>\n`
  );
}

function time<T>(work: () => Promise<T>): Promise<[T, number]> {
  const start = performance.now();
  return work().then((result) => [result, performance.now() - start]);
}

describe.skipIf(process.env["PERF"] !== "1")("검색 성능(노트 5,000개)", () => {
  it("쿼리 응답을 잰다", { timeout: 600_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), "devnote-perf-"));
    try {
      for (let c = 0; c < 50; c += 1) {
        const folder = join(root, "notes", `카테고리-${c}`);
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, "_category.json"), JSON.stringify({ title: `카테고리 ${c}`, order: [] }), "utf8");
        await Promise.all(Array.from({ length: NOTES / 50 }, (_, i) => writeFile(join(folder, `노트-${c * 100 + i}.html`), noteHtml(c * 100 + i), "utf8")));
      }
      const layout = layoutOf(root);
      const [first, coldMs] = await time(async () => {
        const service = startSearchService(layout);
        await service.ready;
        return service;
      });
      await first.close();
      const [service, warmMs] = await time(async () => {
        const reopened = startSearchService(layout);
        await reopened.ready;
        return reopened;
      });

      const queries = ["타이밍", "클럭타이밍문제", "인터럽트 세마포어", '"리셋 펌웨어"', "코드: HAL_Delay", "제목: 노트 4321", "클럭", "버스", "큐", "0x3A"];
      const results: string[] = [];
      for (const query of queries) {
        await service.search(query); // 첫 실행 준비
        const runs: number[] = [];
        let count = 0;
        for (let i = 0; i < 5; i += 1) {
          const [hits, ms] = await time(() => service.search(query));
          runs.push(ms);
          count = hits.length;
        }
        runs.sort((a, b) => a - b);
        results.push(`${query.padEnd(16)} 중앙값 ${runs[2]?.toFixed(1)}ms  최대 ${runs[4]?.toFixed(1)}ms  결과 ${count}개`);
      }
      const [hit] = await service.search("클럭타이밍문제");
      await service.close();
      console.log([`처음 색인 ${(coldMs / 1000).toFixed(1)}s, 다시 열기(바뀐 것 없음) ${warmMs.toFixed(0)}ms`, ...results].join("\n"));
      expect(hit?.title).toMatch(/^노트 4321 /);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
