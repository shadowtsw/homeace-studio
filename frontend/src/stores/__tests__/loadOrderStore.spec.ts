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
  it("asks again when a save of the entry ran and ended since the load asked", async () => {
    const order = useLoadOrderStore();
    const firstLoad = held<string>();
    const fetch = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(firstLoad.promise)
      .mockResolvedValueOnce("saved");

    const loading = order.load({ entityId: "scene.a", fetch });
    await order.save({ entityId: "scene.a", send: () => Promise.resolve("saved") });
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

  it("waits for a save that runs: an answer from before it ends would be the old state", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    let inHa = "before the save";
    const fetch = vi.fn<() => Promise<string>>(() => Promise.resolve(inHa));

    const saving = order.save({ entityId: "scene.a", send: () => save.promise });
    const loading = order.load({ entityId: "scene.a", fetch });
    inHa = "saved";
    save.resolve("saved");
    await saving;

    await expect(loading).resolves.toBe("saved");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("an answer that comes while a save runs does not count: the save began after the load", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    const firstLoad = held<string>();
    const fetch = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(firstLoad.promise)
      .mockResolvedValueOnce("saved");

    const loading = order.load({ entityId: "scene.a", fetch });
    const saving = order.save({ entityId: "scene.a", send: () => save.promise });
    firstLoad.resolve("before the save");
    await Promise.resolve();
    save.resolve("saved");
    await saving;

    await expect(loading).resolves.toBe("saved");
  });

  it("two saves in a row: the load waits for both", async () => {
    const order = useLoadOrderStore();
    const [first, second] = [held<string>(), held<string>()];
    let inHa = "before";
    // An answer travels: the second save has begun before it arrives
    const fetch = vi.fn<() => Promise<string>>(async () => {
      const answer = inHa;
      await new Promise((done) => setTimeout(done));
      return answer;
    });

    const saving = order
      .save({ entityId: "scene.a", send: () => first.promise })
      .then(() => order.save({ entityId: "scene.a", send: () => second.promise }));
    const loading = order.load({ entityId: "scene.a", fetch });
    inHa = "one";
    first.resolve("one");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    inHa = "two";
    second.resolve("two");
    await saving;

    await expect(loading).resolves.toBe("two");
  });

  it("a save that failed (entry deleted meanwhile, HA not answering) ends the waiting", async () => {
    const order = useLoadOrderStore();
    const save = held<string>();
    const fetch = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("gone"));

    const saving = order.save({ entityId: "helper.a", send: () => save.promise });
    const loading = order.load({ entityId: "helper.a", fetch });
    save.reject(new Error("gone"));

    await expect(saving).rejects.toThrow("gone");
    await expect(loading).rejects.toThrow("gone");
  });

  it("counts a failed save too: HA may have written before the error", async () => {
    const order = useLoadOrderStore();
    const firstLoad = held<string>();
    const fetch = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(firstLoad.promise)
      .mockResolvedValueOnce("now");

    const loading = order.load({ entityId: "helper.a", fetch });
    const saving = order.save({
      entityId: "helper.a",
      send: () => Promise.reject(new Error("timeout")),
    });
    await expect(saving).rejects.toThrow("timeout");
    firstLoad.resolve("before");

    await expect(loading).resolves.toBe("now");
  });

  it("asks three times at most, however often the entry is saved meanwhile", async () => {
    const order = useLoadOrderStore();
    const fetch = vi.fn<() => Promise<string>>(async () => {
      await order.save({ entityId: "scene.a", send: () => Promise.resolve("again") });
      return "old";
    });

    await expect(order.load({ entityId: "scene.a", fetch })).resolves.toBe("old");
    expect(fetch).toHaveBeenCalledTimes(3);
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
