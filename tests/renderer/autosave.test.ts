import { describe, expect, it } from "vitest";
import { AutosaveScheduler, type AutosaveTimers } from "../../src/renderer/editor/autosave.js";

/** 손으로 돌리는 시계. */
class ManualClock implements AutosaveTimers {
  private current = 0;
  private nextId = 1;
  private readonly pending = new Map<number, { at: number; handler: () => void }>();

  setTimeout(handler: () => void, ms: number): number {
    const id = this.nextId++;
    this.pending.set(id, { at: this.current + ms, handler });
    return id;
  }

  clearTimeout(id: number): void {
    this.pending.delete(id);
  }

  now(): number {
    return this.current;
  }

  async advance(ms: number): Promise<void> {
    this.current += ms;
    for (const [id, timer] of [...this.pending]) {
      if (timer.at > this.current) continue;
      this.pending.delete(id);
      timer.handler();
    }
    await Promise.resolve();
    await Promise.resolve();
  }
}

function setup() {
  const clock = new ManualClock();
  const saves: number[] = [];
  let release: (() => void) | null = null;
  let blocking = false;
  const scheduler = new AutosaveScheduler(
    () => {
      saves.push(clock.now());
      if (!blocking) return Promise.resolve();
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    { debounceMs: 2000, maxWaitMs: 15000 },
    clock,
  );
  return {
    clock,
    saves,
    scheduler,
    block: () => {
      blocking = true;
    },
    release: () => release?.(),
  };
}

describe("자동 저장", () => {
  it("입력이 2초 멈추면 한 번 저장한다", async () => {
    const { clock, saves, scheduler } = setup();
    scheduler.markDirty();
    await clock.advance(1000);
    scheduler.markDirty();
    await clock.advance(1999);
    expect(saves).toEqual([]);
    await clock.advance(1);
    expect(saves).toEqual([3000]);
  });

  it("쉬지 않고 입력해도 15초 안에는 저장한다", async () => {
    const { clock, saves, scheduler } = setup();
    for (let elapsed = 0; elapsed < 16000; elapsed += 1000) {
      scheduler.markDirty();
      await clock.advance(1000);
    }
    expect(saves[0]).toBe(15000);
  });

  it("flush 는 기다리지 않고 바로 저장한다", async () => {
    const { saves, scheduler } = setup();
    scheduler.markDirty();
    await scheduler.flush();
    expect(saves).toEqual([0]);
  });

  it("변경이 없으면 저장하지 않는다", async () => {
    const { saves, scheduler } = setup();
    await scheduler.flush();
    expect(saves).toEqual([]);
  });

  it("저장 중에 생긴 변경은 끝난 뒤 이어서 저장하고, flush 는 그것까지 기다린다", async () => {
    const { clock, saves, scheduler, block, release } = setup();
    block();
    scheduler.markDirty();
    const first = scheduler.flush();
    await clock.advance(10);
    scheduler.markDirty();
    const second = scheduler.flush();
    expect(saves).toHaveLength(1);
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(saves).toHaveLength(2);
    release();
    await Promise.all([first, second]);
    expect(scheduler.hasPendingChanges).toBe(false);
  });
});
