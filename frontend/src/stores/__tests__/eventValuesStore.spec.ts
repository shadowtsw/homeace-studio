import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useEventValuesStore } from "../eventValuesStore";

const fetchEventValues = vi.fn<(entityId: string) => Promise<unknown>>();
vi.mock("@/services/editorService", () => ({
  fetchEventValues: (entityId: string) => fetchEventValues(entityId),
}));

describe("eventValuesStore (0.17.0, Fund 18)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchEventValues.mockReset();
  });

  it("reads a history once while it is being read and while it is fresh", async () => {
    fetchEventValues.mockResolvedValue({
      entityId: "event.dimmer",
      days: 10,
      isTrimmed: false,
      types: [],
    });
    const store = useEventValuesStore();

    await Promise.all([store.load("event.dimmer"), store.load("event.dimmer")]);
    await store.load("event.dimmer");

    expect(fetchEventValues).toHaveBeenCalledTimes(1);
    expect(store.statusOf("event.dimmer")).toBe("ready");
  });

  it("does not ask again at once after a failure, so building a menu cannot fetch in a loop", async () => {
    fetchEventValues.mockRejectedValue(new Error("offline"));
    const store = useEventValuesStore();

    await store.load("event.dimmer");
    await store.load("event.dimmer");

    expect(fetchEventValues).toHaveBeenCalledTimes(1);
    expect(store.statusOf("event.dimmer")).toBe("failed");
  });
});
