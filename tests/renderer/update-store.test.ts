import { afterEach, describe, expect, it, vi } from "vitest";
import type { UpdateState } from "@shared/app-update.js";
import { followUpdateState, useUpdateStore } from "../../src/renderer/shell/update-store.js";

describe("업데이트 상태 따라가기(설정 창)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    useUpdateStore.setState({ state: { kind: "unsupported" } });
  });

  it("지금 상태를 읽고, 바뀌면 따라가며, 멈추면 더 받지 않는다", async () => {
    let notify: (state: UpdateState) => void = () => undefined;
    const stop = vi.fn();
    vi.stubGlobal("window", {
      devnote: {
        update: {
          state: () => Promise.resolve<UpdateState>({ kind: "idle" }),
          onChanged: (listener: (state: UpdateState) => void) => {
            notify = listener;
            return stop;
          },
        },
      },
    });

    const unfollow = followUpdateState();
    await vi.waitFor(() => expect(useUpdateStore.getState().state).toEqual({ kind: "idle" }));
    notify({ kind: "checking" } as UpdateState);
    expect(useUpdateStore.getState().state.kind).toBe("checking");
    unfollow();
    expect(stop).toHaveBeenCalledOnce();
  });
});
