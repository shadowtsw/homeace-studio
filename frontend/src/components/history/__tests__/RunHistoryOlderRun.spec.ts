// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import type { Run, RunConfig, RunHistory } from "@/services/tracesService";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import RunHistoryView from "../RunHistoryView.vue";

const api = vi.hoisted(() => ({
  runs: vi.fn<(entityId: string) => Promise<RunHistory>>(),
}));

vi.mock("@/services/tracesService", async (original) => ({
  ...(await original<typeof import("@/services/tracesService")>()),
  fetchRunHistory: api.runs,
}));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<typeof import("@/services/editorService")>()),
  fetchEntities: () => Promise.resolve([]),
}));

const entry = {
  entityId: "automation.flur",
  name: "Flur",
  kind: "automation",
  domain: "automation",
  isDisabled: false,
} as unknown as Entry;

/** Today's flow: one trigger, one step. */
const trigger = {
  id: "triggers.0",
  section: "triggers",
  title: "Tür geht auf",
  chips: [],
  branches: [],
} as unknown as DisplayBlock;
const step = {
  id: "actions.0",
  section: "actions",
  title: "Licht an",
  chips: [],
  branches: [],
} as unknown as DisplayBlock;
const flow = { triggers: [trigger], conditions: [], actions: [step] } as unknown as DisplayFlow;

/** Fired by its first trigger, HA's number only: no entity in the trigger's data. */
const runOn = (configAtRun: RunConfig): Run => ({
  runId: "run-1",
  startedAt: "2026-12-23T10:00:00Z",
  finishedAt: "2026-12-23T10:00:01Z",
  result: "finished",
  lastStep: "action/0",
  error: null,
  start: {
    triggerIndex: 0,
    entityId: null,
    from: null,
    to: null,
    description: null,
    by: "trigger",
  },
  configAtRun,
  steps: ["trigger/0", "action/0"].map((path) => ({
    path,
    at: "2026-12-23T10:00:00Z",
    result: null,
    error: null,
  })),
});

async function mountWith(run: Run) {
  // The flow shown is the one the runs were compared with
  useEditorStore().flow = {
    entityId: entry.entityId,
    kind: "automation",
    config: {},
    entityNames: {},
    isEditable: true,
  };
  api.runs.mockResolvedValue({
    entityId: entry.entityId,
    storedTraces: 5,
    todaysConfig: {},
    runs: [run],
  });
  const wrapper = mount(RunHistoryView, {
    props: {
      entry,
      flow,
      isTechnicalDetailsVisible: false,
      isEditable: true,
      hasUnsavedChanges: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  api.runs.mockReset();
});

/** A run of an older flow is never put on today's blocks (0.17.3, old runs). */
describe("RunHistoryView, a run of an older flow", () => {
  it("shows a run of today's flow block by block, with the trigger by its number", async () => {
    const view = await mountWith(runOn("current"));

    expect(view.find(".history__steps").exists()).toBe(true);
    expect(view.find(".history__detail").text()).toContain("Tür geht auf");
  });

  it("says the flow changed instead of putting the run on today's blocks", async () => {
    const view = await mountWith(runOn("older"));

    expect(view.find(".history__steps").exists()).toBe(false);
    expect(view.find(".history__detail").text()).toContain(de.history.configAtRun.older);
    // The number may name another trigger now: no name of today's
    expect(view.text()).not.toContain("Tür geht auf");
    // "Im Ablauf zeigen" stays: the bar above the flow says the same
    expect(view.find(".history__head-buttons .btn").exists()).toBe(true);
  });

  it("says so too when HA did not tell what the flow looked like", async () => {
    const view = await mountWith(runOn("unknown"));

    expect(view.find(".history__steps").exists()).toBe(false);
    expect(view.find(".history__detail").text()).toContain(de.history.configAtRun.unknown);
  });
});
