import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchEntityProperties } from "@/services/entitiesService";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import type { EntityProperties } from "@/types/entity";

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

  it("applies a save only for the open entity", async () => {
    vi.mocked(fetchEntityProperties).mockResolvedValueOnce(props("light.a"));
    const store = useEntityDetailStore();
    await store.load("light.a");

    store.apply(props("light.other"));
    expect(store.current?.entityId).toBe("light.a");
  });
});
