import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchDependencies, type Dependencies } from "@/services/dependenciesService";

import { useDependenciesStore } from "../dependenciesStore";
import { useDetailCacheStore } from "../detailCacheStore";

vi.mock("@/constants/detailCache", async (original) => ({
  ...(await original<typeof import("@/constants/detailCache")>()),
  DETAIL_CACHE_MAX_ENTRIES: 0,
}));
vi.mock("@/services/dependenciesService", () => ({
  fetchDependencies: vi.fn<(entityId: string) => Promise<Dependencies>>(),
}));

describe("the details with the cache switched off", () => {
  beforeEach(() => void setActivePinia(createPinia()));

  it("empty at once, like before there was one", async () => {
    vi.mocked(fetchDependencies).mockImplementation(async (entityId) => ({
      entityId,
      uses: [],
      usedBy: [],
    }));
    const store = useDependenciesStore();
    await store.load("automation.a");
    await store.load("automation.b");
    void store.load("automation.a");

    expect(store.current).toBeNull();
    expect(useDetailCacheStore().waitingFor("dependencies", "automation.a")).toBeNull();
  });
});
