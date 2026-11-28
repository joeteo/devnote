export interface AutosaveTimers {
  setTimeout(handler: () => void, ms: number): number;
  clearTimeout(id: number): void;
  now(): number;
}

export interface AutosaveOptions {
  /** 입력이 이만큼 멈추면 저장한다. */
  readonly debounceMs: number;
  /** 쉬지 않고 입력해도 첫 변경 후 이 시간 안에는 저장한다. */
  readonly maxWaitMs: number;
}

const browserTimers: AutosaveTimers = {
  setTimeout: (handler, ms) => window.setTimeout(handler, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  now: () => Date.now(),
};

/**
 * 디바운스 자동 저장. 저장은 한 번에 하나만 돈다.
 * save 는 호출되는 순간 내용을 떠 가야 한다. flush 는 그 시점까지의 변경이 모두 저장된 뒤 끝난다.
 */
export class AutosaveScheduler {
  private timer: number | null = null;
  private firstDirtyAt: number | null = null;
  private dirty = false;
  private running: Promise<void> | null = null;

  constructor(
    private readonly save: () => Promise<void>,
    private readonly options: AutosaveOptions,
    private readonly timers: AutosaveTimers = browserTimers,
  ) {}

  get hasPendingChanges(): boolean {
    return this.dirty || this.running !== null;
  }

  markDirty(): void {
    this.dirty = true;
    const now = this.timers.now();
    this.firstDirtyAt ??= now;
    this.clearTimer();
    const untilMaxWait = this.firstDirtyAt + this.options.maxWaitMs - now;
    const wait = Math.max(0, Math.min(this.options.debounceMs, untilMaxWait));
    this.timer = this.timers.setTimeout(() => void this.flush(), wait);
  }

  async flush(): Promise<void> {
    this.clearTimer();
    for (;;) {
      if (this.running !== null) {
        await this.running;
        continue;
      }
      if (!this.dirty) return;
      this.dirty = false;
      this.firstDirtyAt = null;
      this.running = this.save().finally(() => {
        this.running = null;
      });
    }
  }

  dispose(): void {
    this.clearTimer();
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    this.timers.clearTimeout(this.timer);
    this.timer = null;
  }
}
