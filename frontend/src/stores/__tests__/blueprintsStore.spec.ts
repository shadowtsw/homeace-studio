import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BlueprintView } from "@/services/blueprintsService";

const fetchBlueprint = vi.fn<() => Promise<BlueprintView>>();
vi.mock("@/services/blueprintsService", () => ({
  fetchBlueprint: () => fetchBlueprint(),
  fetchBlueprints: vi.fn<() => Promise<never[]>>(async () => []),
}));

const { useBlueprintsStore } = await import("../blueprintsStore");

const target = { domain: "automation", path: "demo/light_on_motion.yaml" } as const;

describe("blueprintsStore.read", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchBlueprint.mockReset();
  });

  it("lets a second caller wait for the read already running (0.17-Fund 4)", async () => {
    let answer!: (view: BlueprintView) => void;
    fetchBlueprint.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const store = useBlueprintsStore();

    // "pick" starts the read, the drop onto a folder waits for it
    store.pick(target);
    let isDone = false;
    const waiting = store.read(target).then(() => (isDone = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Not done before HA answers: afterwards readOf must hold the answer
    expect(isDone).toBe(false);
    expect(store.readOf(target)).toEqual({ status: "loading" });

    answer({ name: "Light on motion" } as unknown as BlueprintView);
    await waiting;
    expect(store.readOf(target)?.status).toBe("ok");
    expect(fetchBlueprint).toHaveBeenCalledOnce();
  });
});
