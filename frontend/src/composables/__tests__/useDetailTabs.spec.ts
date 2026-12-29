// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, defineComponent, h, ref } from "vue";

import { DETAIL_TAB } from "@/constants/entries";
import type { Run, RunHistory } from "@/services/tracesService";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { Entry } from "@/types/entry";

import { useDetailTabs } from "../useDetailTabs";

const A = "automation.a";
const B = "automation.b";
const HELPER = "input_boolean.h";

const runsOf = vi.hoisted(() => ({ ids: ["r1", "r2"] }));
vi.mock("@/services/tracesService", () => ({
  fetchRunHistory: (entityId: string): Promise<RunHistory> =>
    Promise.resolve({
      entityId,
      storedTraces: 5,
      todaysConfig: {},
      runs: runsOf.ids.map((runId) => ({ runId }) as Run),
    }),
  keepRuns: vi.fn<() => Promise<void>>(),
}));
vi.mock("@/services/dependenciesService", () => ({
  fetchDependencies: () => Promise.resolve({ uses: [], usedBy: [] }),
}));

const kindOf = (entityId: string): Entry["kind"] => (entityId === HELPER ? "helper" : "automation");

/** The detail of the open entry, with A and B in two tabs and A shown. */
function openDetail({ isEnabled = true } = {}) {
  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  const trail = useDetailTrailStore();
  useSettingsStore().isTabsEnabled = isEnabled;
  studio.selectEntry(A);
  if (isEnabled) tabs.openMany([B]);
  studio.selectEntry(A);

  const entry = computed(() => {
    const entityId = studio.selectedEntityId;
    return entityId ? ({ entityId, kind: kindOf(entityId) } as Entry) : null;
  });
  let detail: ReturnType<typeof useDetailTabs> | null = null;
  mount(
    defineComponent({
      setup() {
        detail = useDetailTabs({ entry, box: ref(null) });
        return () => h("div");
      },
    }),
  );
  if (!detail) throw new Error("The detail did not start");
  const started: ReturnType<typeof useDetailTabs> = detail;

  async function go(entityId: string | null): Promise<void> {
    studio.selectEntry(entityId);
    await flushPromises();
  }
  return { studio, tabs, trail, traces: useTracesStore(), detail: started, go };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  runsOf.ids = ["r1", "r2"];
});

describe("useDetailTabs: an open tab comes back as it was left", () => {
  it("on its own tab of the detail", async () => {
    const { detail, go } = openDetail();
    detail.selectTab(DETAIL_TAB.versions);
    await go(B);
    detail.selectTab(DETAIL_TAB.properties);

    await go(A);
    expect(detail.activeTab.value).toBe(DETAIL_TAB.versions);
    await go(B);
    expect(detail.activeTab.value).toBe(DETAIL_TAB.properties);
  });

  it("a newly opened entry follows the tab picked last, as before", async () => {
    const { detail, go } = openDetail();
    detail.selectTab(DETAIL_TAB.versions);

    await go("automation.new");
    expect(detail.activeTab.value).toBe(DETAIL_TAB.versions);
    await go(HELPER);
    expect(detail.activeTab.value).toBe(DETAIL_TAB.settings);
  });

  it("with the run it had on its flow, which counts as no new showing", async () => {
    const { detail, traces, go } = openDetail();
    await traces.load(A);
    detail.showRunOnFlow("r1");
    await flushPromises();
    await go(B);
    expect(traces.shownRunId).toBeNull();

    await go(A);

    expect(traces.current?.entityId).toBe(A);
    expect(traces.shownRunId).toBe("r1");
    expect(traces.showings).toBe(1);

    // And after the next change once more
    await go(B);
    await go(A);
    expect(traces.shownRunId).toBe("r1");
  });

  it("a run hidden before stays hidden, and one HA dropped leaves the plain flow", async () => {
    const { detail, traces, go } = openDetail();
    await traces.load(A);
    detail.showRunOnFlow("r1");
    await flushPromises();
    await go(B);
    runsOf.ids = ["r2"];
    await go(A);
    expect(traces.current?.runs.some((run) => run.runId === traces.shownRunId)).toBe(false);

    traces.showOnFlow(null);
    await flushPromises();
    await go(B);
    await go(A);
    expect(traces.shownRunId).toBeNull();
  });
});

describe("useDetailTabs: while the tabs rest (0.17)", () => {
  it("every entry starts on the tab picked last, without a run", async () => {
    const { detail, traces, go } = openDetail({ isEnabled: false });
    await traces.load(A);
    detail.showRunOnFlow("r1");
    detail.selectTab(DETAIL_TAB.versions);
    await go(B);
    detail.selectTab(DETAIL_TAB.properties);

    await go(A);

    expect(detail.activeTab.value).toBe(DETAIL_TAB.properties);
    expect(traces.shownRunId).toBeNull();
  });

  it("a way back leads to the tab the jump started from", async () => {
    const { detail, trail } = openDetail({ isEnabled: false });
    detail.selectTab(DETAIL_TAB.properties);
    trail.jump({ from: { entityId: A, name: "A", tab: DETAIL_TAB.dependencies }, to: B });
    await flushPromises();
    expect(detail.activeTab.value).toBe(DETAIL_TAB.properties);

    trail.back();
    await flushPromises();

    expect(detail.activeTab.value).toBe(DETAIL_TAB.dependencies);
  });
});

describe('useDetailTabs: the tab "Wert"', () => {
  const tabsOf = (entityId: string, kind: Entry["kind"] = "helper"): string[] => {
    let tabs: string[] = [];
    mount(
      defineComponent({
        setup() {
          const entry = ref({ entityId, kind } as Entry);
          tabs = useDetailTabs({ entry, box: ref(null) }).tabs.value;
          return () => h("div");
        },
      }),
    );
    return tabs;
  };

  it.each(["input_number", "input_text", "input_select", "input_datetime", "counter", "timer"])(
    "stands second for %s",
    (domain) => {
      expect(tabsOf(`${domain}.x`)[1]).toBe(DETAIL_TAB.value);
    },
  );

  it.each(["input_boolean.x", "input_button.x", "schedule.x", "light.group", "binary_sensor.t"])(
    "is not there for %s",
    (entityId) => {
      expect(tabsOf(entityId)).not.toContain(DETAIL_TAB.value);
    },
  );
});
