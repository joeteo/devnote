/** 열린 편집기들의 미저장 변경. 창을 닫기 전에 모두 흘려보낸다. */

type Flush = () => Promise<void>;

const flushes = new Set<Flush>();

export function registerPendingSave(flush: Flush): () => void {
  flushes.add(flush);
  return () => flushes.delete(flush);
}

export async function flushAllPendingSaves(): Promise<void> {
  await Promise.allSettled([...flushes].map((flush) => flush()));
}
