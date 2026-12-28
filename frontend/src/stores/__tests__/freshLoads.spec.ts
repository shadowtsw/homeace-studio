import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchAiPlans } from "@/services/aiService";
import { fetchBattery } from "@/services/batteryService";
import { fetchBlueprints } from "@/services/blueprintsService";
import { fetchCheckup, ignoreFinding } from "@/services/checkupService";
import { fetchCleanup } from "@/services/cleanupService";
import { fetchDependencies } from "@/services/dependenciesService";
import { fetchEntityProperties } from "@/services/entitiesService";
import { fetchEntryAreas } from "@/services/entryAreasService";
import { fetchFolders } from "@/services/foldersService";
import { fetchAreas } from "@/services/lookupsService";
import { fetchTrash } from "@/services/versionsService";
import { useAiStore } from "@/stores/aiStore";
import { useBatteryStore } from "@/stores/batteryStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useCleanupStore } from "@/stores/cleanupStore";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";

vi.mock("@/services/aiService");
vi.mock("@/services/batteryService");
vi.mock("@/services/blueprintsService");
vi.mock("@/services/cleanupService");
vi.mock("@/services/dependenciesService");
vi.mock("@/services/entitiesService");
vi.mock("@/services/entryAreasService");
vi.mock("@/services/foldersService");
vi.mock("@/services/lookupsService");
vi.mock("@/services/versionsService");
vi.mock("@/services/checkupService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/checkupService")>()),
  fetchCheckup: vi.fn<() => Promise<unknown>>(),
  ignoreFinding: vi.fn<() => Promise<void>>(),
}));

type Case = {
  name: string;
  fetch: (...args: never[]) => Promise<unknown>;
  /** HA's answer while `word` is what it has. */
  answer: (word: string) => unknown;
  open: () => { load: () => Promise<unknown>; shown: () => unknown };
};

const CASES: Case[] = [
  {
    name: "check-up",
    fetch: fetchCheckup,
    answer: (key) => ({ findings: [{ key, kind: "stale" }], ignoredCount: 0 }),
    open: () => {
      const store = useCheckupStore();
      return { load: () => store.load(), shown: () => store.findings[0]?.key };
    },
  },
  {
    name: "trash",
    fetch: fetchTrash,
    answer: (id) => [{ id }],
    open: () => {
      const store = useCheckupStore();
      return {
        load: () => store.loadTrash(),
        shown: () => (store.trash[0] as { id?: string } | undefined)?.id,
      };
    },
  },
  {
    name: "batteries",
    fetch: fetchBattery,
    answer: (deviceId) => ({ devices: [{ deviceId, usedBy: [] }], counts: { needsCare: 0 } }),
    open: () => {
      const store = useBatteryStore();
      return { load: () => store.load(), shown: () => store.devices[0]?.deviceId };
    },
  },
  {
    name: "blueprints",
    fetch: fetchBlueprints,
    answer: (path) => [{ domain: "automation", path, users: [] }],
    open: () => {
      const store = useBlueprintsStore();
      return { load: () => store.load(), shown: () => store.allRows[0]?.path };
    },
  },
  {
    name: "clean-up",
    fetch: fetchCleanup,
    answer: (key) => ({ proposals: [{ key }], ignoredCount: 0 }),
    open: () => {
      const store = useCleanupStore();
      return { load: () => store.load(), shown: () => store.proposals[0]?.key };
    },
  },
  {
    name: "areas",
    fetch: fetchEntryAreas,
    answer: (areaId) => [{ entityId: "script.a", areas: [{ areaId }] }],
    open: () => {
      const store = useEntryAreasStore();
      return { load: () => store.load(), shown: () => store.linksOf("script.a")[0]?.areaId };
    },
  },
  {
    name: "folder plans",
    fetch: fetchAiPlans,
    answer: (id) => [{ id, status: "open" }],
    open: () => {
      const store = useAiStore();
      return { load: () => store.loadPlans(), shown: () => store.plans[0]?.id };
    },
  },
  {
    name: "dependencies",
    fetch: fetchDependencies,
    answer: (word) => ({ entityId: "script.a", unread: [], word }),
    open: () => {
      const store = useDependenciesStore();
      return {
        load: () => store.load("script.a"),
        shown: () => (store.current as { word?: string } | null)?.word,
      };
    },
  },
  {
    name: "details of an entity",
    fetch: fetchEntityProperties,
    answer: (displayName) => ({ entityId: "light.a", displayName }),
    open: () => {
      const store = useEntityDetailStore();
      return { load: () => store.load("light.a"), shown: () => store.current?.displayName };
    },
  },
  {
    name: "folders",
    fetch: fetchFolders,
    answer: (word) => ({ saved: [word], colors: {}, order: {} }),
    open: () => {
      const store = useFoldersStore();
      return { load: () => store.load(), shown: () => store.folders[0] };
    },
  },
  {
    name: "areas, floors, labels and tags",
    fetch: fetchAreas,
    answer: (areaId) => [{ areaId }],
    open: () => {
      const store = useLookupsStore();
      return { load: () => store.load(), shown: () => store.areas[0]?.areaId };
    },
  },
];

/** HA as it is right now: each request gets what HA has when it is asked, once it is let go. */
function haOf({ fetch, answer }: Case) {
  const waiting: (() => void)[] = [];
  const ha = { word: "old", isAway: false, waiting };
  vi.mocked(fetch).mockImplementation(() => {
    const { word, isAway } = ha;
    return new Promise((resolve, reject) =>
      waiting.push(() => (isAway ? reject(new Error("away")) : resolve(answer(word) as never))),
    );
  });
  return ha;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  vi.mocked(fetchTrash).mockResolvedValue([]);
  vi.mocked(fetchCheckup).mockResolvedValue({ findings: [], ignoredCount: 0 } as never);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe.each(CASES)("what is loaded again after a change: $name", (item) => {
  it("shows the change that came while it was still loading", async () => {
    const ha = haOf(item);
    const { load, shown } = item.open();

    void load();
    ha.word = "new";
    let isDone = false;
    void load().then(() => (isDone = true));
    // The answers come in order, each when it is asked for
    ha.waiting[0]?.();
    await flushPromises();
    if (ha.waiting.length > 1) {
      ha.waiting[1]?.();
      await flushPromises();
    }

    expect(shown()).toBe("new");
    expect(isDone).toBe(true);
  });

  it("never lets an older answer replace a newer one", async () => {
    const ha = haOf(item);
    const { load, shown } = item.open();

    void load();
    ha.word = "new";
    void load();
    // The later ones first, wherever they are on their way at the same time
    for (let round = 0; round < 4 && ha.waiting.length > 0; round++) {
      ha.waiting.pop()?.();
      await flushPromises();
    }

    expect(shown()).toBe("new");
  });
});

/** What belongs to the open entry or entity: another one is asked for at once. */
const OF_ONE = [
  {
    name: "dependencies",
    fetch: fetchDependencies,
    answer: (entityId: string) => ({ entityId, unread: [] }),
    open: useDependenciesStore,
  },
  {
    name: "details of an entity",
    fetch: fetchEntityProperties,
    answer: (entityId: string) => ({ entityId }),
    open: useEntityDetailStore,
  },
];

describe.each(OF_ONE)("$name of the one that is open", ({ fetch, answer, open }) => {
  it("does not wait for the answer about the one before, and drops it", async () => {
    let answerFirst!: () => void;
    vi.mocked(fetch as (entityId: string) => Promise<unknown>).mockImplementation((entityId) =>
      entityId === "light.a"
        ? new Promise((resolve) => (answerFirst = () => resolve(answer(entityId))))
        : Promise.resolve(answer(entityId)),
    );
    const store = open();
    const first = store.load("light.a");
    void store.load("light.a");
    await store.load("light.b");
    expect(store.current?.entityId).toBe("light.b");

    answerFirst();
    await first;
    await flushPromises();
    expect(store.current?.entityId).toBe("light.b");
    expect(store.isLoading).toBe(false);
    // Nobody asks about it any more: once was enough
    expect(vi.mocked(fetch).mock.calls).toEqual([["light.a"], ["light.b"]]);
  });
});

describe("checkupStore", () => {
  it("does not bring an ignored finding back with an answer from before", async () => {
    const ha = haOf(CASES[0]!);
    vi.mocked(ignoreFinding).mockResolvedValue();
    const store = useCheckupStore();
    const first = store.load();
    ha.waiting.shift()?.();
    await first;

    void store.load();
    ha.word = "another";
    await store.ignore("old");
    while (ha.waiting.length > 0) {
      ha.waiting.shift()?.();
      await flushPromises();
    }

    expect(store.findings.map(({ key }) => key)).toEqual(["another"]);
  });
});
