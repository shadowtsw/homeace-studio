import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/services/api";
import { fetchEntityProperties } from "@/services/entitiesService";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EntityProperties } from "@/types/entity";
import type { Entry } from "@/types/entry";

vi.mock("@/services/entitiesService", () => ({
  fetchEntityProperties: vi.fn<(entityId: string) => Promise<EntityProperties>>(),
}));

const props = (entityId: string) => ({ entityId }) as EntityProperties;

function later<T>(): { promise: Promise<T>; arrive: (value: T) => void } {
  let arrive!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (arrive = resolve));
  return { promise, arrive };
}

describe("entityDetailStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntityProperties).mockReset();
  });

  afterEach(() => void vi.restoreAllMocks());

  it("drops a slow answer for an entity that is no longer open", async () => {
    const slow = later<EntityProperties>();
    vi.mocked(fetchEntityProperties)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(props("light.b"));
    const store = useEntityDetailStore();

    const first = store.load("light.a");
    await store.load("light.b");
    slow.arrive(props("light.a"));
    await first;

    expect(store.current?.entityId).toBe("light.b");
  });

  // Finding 130: F5 while Home Assistant starts
  it("HA was starting: the properties come by themselves with the next list of entries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchEntityProperties).mockRejectedValue(new ApiError("HA_UNREACHABLE", 503));
    const store = useEntityDetailStore();
    await store.load("light.a");
    await flushPromises();
    expect(store.hasError).toBe(true);

    vi.mocked(fetchEntityProperties).mockResolvedValue(props("light.a"));
    useEntriesStore().entries = [{ entityId: "automation.a" } as Entry];
    await flushPromises();

    expect(store.current?.entityId).toBe("light.a");
    expect(store.hasError).toBe(false);
  });

  it("logs no error for an entity that is gone meanwhile, but still shows it", async () => {
    vi.mocked(fetchEntityProperties).mockRejectedValueOnce(new ApiError("ENTITY_NOT_FOUND", 404));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = useEntityDetailStore();

    await store.load("input_boolean.old_name");

    expect(logged).not.toHaveBeenCalled();
    expect(store.hasError).toBe(true);
    logged.mockRestore();
  });

  it("names the open entity HA answers as gone, and only that one (owner 11.12.)", async () => {
    vi.mocked(fetchEntityProperties)
      .mockRejectedValueOnce(new ApiError("ENTITY_NOT_FOUND", 404))
      .mockRejectedValueOnce(new Error("offline"));
    const store = useEntityDetailStore();

    await store.load("input_boolean.gone");
    expect(store.goneId).toBe("input_boolean.gone");

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await store.load("input_boolean.other");
    expect(store.goneId).toBeNull();
  });

  it("applies a save only for the open entity", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValueOnce(props("light.a"));
    const store = useEntityDetailStore();
    await store.load("light.a");

    store.apply(props("light.other"));
    expect(store.current?.entityId).toBe("light.a");
  });

  it("keeps what a save answered: an answer asked for before it is older", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValueOnce(props("light.a"));
    const store = useEntityDetailStore();
    await store.load("light.a");
    const slow = later<EntityProperties>();
    vi.mocked(fetchEntityProperties)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ ...props("light.a"), displayName: "Neu", note: "aus HA" });
    const refreshed = store.refresh();

    store.apply({ ...props("light.a"), displayName: "Neu" });
    slow.arrive({ ...props("light.a"), displayName: "Alt" });
    await refreshed;
    expect(store.current?.displayName).toBe("Neu");

    // What else that answer had to say is not lost: it is asked for once more
    await flushPromises();
    expect(store.current).toMatchObject({ displayName: "Neu", note: "aus HA" });
    expect(fetchEntityProperties).toHaveBeenCalledTimes(3);
  });

  it("reads nothing more once the details were left", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValue(props("light.a"));
    const store = useEntityDetailStore();
    await store.load("light.a");

    store.close("light.a");
    await store.refresh();

    expect(store.current).toBeNull();
    expect(fetchEntityProperties).toHaveBeenCalledTimes(1);
  });

  // Counter-review 284, finding 3: what was typed in the details stays only while they stay
  it("keeps what is shown while the entity is read under its new entity ID", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValue({ ...props("light.a"), registryId: "one" });
    const store = useEntityDetailStore();
    await store.load("light.a");
    const slow = later<EntityProperties>();
    vi.mocked(fetchEntityProperties).mockReturnValue(slow.promise);

    store.follow([
      { from: "light.b", to: "light.a" },
      { from: "light.a", to: "light.new" },
    ]);
    const loading = store.load("light.new");
    expect(store.current).toMatchObject({ entityId: "light.new", registryId: "one" });

    slow.arrive({ ...props("light.new"), registryId: "one", displayName: "Neu" });
    await loading;
    expect(store.current?.displayName).toBe("Neu");
  });

  // Counter-review 286, note B: the word about the old ID stood until the next answer
  it("said to be gone or another one's: no word of it is left once it has its new entity ID", async () => {
    const one = { ...props("light.a"), registryId: "one" };
    vi.mocked(fetchEntityProperties)
      .mockResolvedValueOnce(one)
      .mockResolvedValueOnce({ ...props("light.a"), registryId: "two" });
    const store = useEntityDetailStore();
    await store.load("light.a");
    await store.refresh();
    expect([store.goneId, store.isTaken]).toEqual(["light.a", true]);

    store.follow([{ from: "light.a", to: "light.new" }]);

    expect([store.goneId, store.isTaken]).toEqual([null, false]);
    expect(store.current).toEqual({ ...one, entityId: "light.new" });
  });

  it("closing one entity leaves another one opened meanwhile", async () => {
    vi.mocked(fetchEntityProperties).mockImplementation((entityId) =>
      Promise.resolve(props(entityId)),
    );
    const store = useEntityDetailStore();
    await store.load("light.a");
    await store.load("light.b");

    store.close("light.a");

    expect(store.current?.entityId).toBe("light.b");
  });
});
