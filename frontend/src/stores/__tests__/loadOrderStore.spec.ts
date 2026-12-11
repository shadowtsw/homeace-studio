import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useLoadOrderStore } from "../loadOrderStore";

/** A promise the test resolves or rejects itself, like HA taking a moment. */
function held<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe("loadOrderStore (0.16.3, Session 27)", () => {
  it("asks again when the load was asked before a save of the entry ended", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    const firstLoad = held<string>();
    const fetch = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(firstLoad.promise)
      .mockResolvedValueOnce("saved");

    const saving = order.save({ entityId: "scene.a", send: () => save.promise });
    const loading = order.load({ entityId: "scene.a", fetch });
    save.resolve("saved");
    await saving;
    firstLoad.resolve("before the save");

    await expect(loading).resolves.toBe("saved");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("takes a load asked after the save ended", async () => {
    const order = useLoadOrderStore();
    await order.save({ entityId: "scene.a", send: () => Promise.resolve("saved") });
    const fetch = vi.fn<() => Promise<string>>().mockResolvedValue("saved");

    await expect(order.load({ entityId: "scene.a", fetch })).resolves.toBe("saved");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("takes a load that answers before the save ends (the save's own answer follows)", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    const fetch = vi.fn<() => Promise<string>>().mockResolvedValue("before the save");

    const saving = order.save({ entityId: "scene.a", send: () => save.promise });
    await expect(order.load({ entityId: "scene.a", fetch })).resolves.toBe("before the save");
    save.resolve("saved");
    await saving;

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("counts a failed save too: HA may have written before the error", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    const firstLoad = held<string>();
    const fetch = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(firstLoad.promise)
      .mockResolvedValueOnce("now");

    const saving = order.save({ entityId: "helper.a", send: () => save.promise });
    const loading = order.load({ entityId: "helper.a", fetch });
    save.reject(new Error("timeout"));
    await expect(saving).rejects.toThrow("timeout");
    firstLoad.resolve("before");

    await expect(loading).resolves.toBe("now");
  });

  it("asks twice at most", async () => {
    const order = useLoadOrderStore();
    const first = held<string>();
    const second = held<string>();
    const fetch = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const loading = order.load({ entityId: "scene.a", fetch });
    await order.save({ entityId: "scene.a", send: () => Promise.resolve("one") });
    first.resolve("old");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    // A second save while the second load runs: its own answer shows, the load stops here
    await order.save({ entityId: "scene.a", send: () => Promise.resolve("two") });
    second.resolve("one");

    await expect(loading).resolves.toBe("one");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("leaves other entries alone", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    const load = held<string>();
    const fetch = vi.fn<() => Promise<string>>().mockReturnValueOnce(load.promise);

    const saving = order.save({ entityId: "scene.a", send: () => save.promise });
    const loading = order.load({ entityId: "scene.b", fetch });
    save.resolve("saved");
    await saving;
    load.resolve("b");

    await expect(loading).resolves.toBe("b");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
