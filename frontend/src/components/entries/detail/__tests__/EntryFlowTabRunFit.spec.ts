// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import type { Raw } from "@/core/blueprints/import/tree";
import de from "@/locales/de";
import type { Run, RunConfig, RunHistory } from "@/services/tracesService";
import { useEditorStore } from "@/stores/editorStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { DisplayFlow } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { toDisplayFlow, type FlowTexts } from "@/utils/flow/toDisplayFlow";

import EntryFlowTab from "../EntryFlowTab.vue";

const api = vi.hoisted(() => ({
  runs: vi.fn<(entityId: string) => Promise<RunHistory>>(),
}));
vi.mock("@/services/tracesService", async (original) => ({
  ...(await original<typeof import("@/services/tracesService")>()),
  fetchRunHistory: api.runs,
}));

const entry = { entityId: "automation.hall_light", kind: "automation" } as Entry;

const on = (name: string): Raw => ({ action: "light.turn_on", target: { entity_id: name } });
/** Version 1: the run ran it. */
const V1: Raw = {
  alias: "Hall light",
  triggers: [{ trigger: "state", entity_id: "binary_sensor.hall", to: "on" }],
  actions: [on("light.hall"), on("light.stairs")],
};
/** Version 2, saved in HomeAce: a step in first place, the others move down by one. */
const V2: Raw = { ...V1, actions: [{ action: "notify.notify" }, ...(V1.actions as Raw[])] };

const runOf = (configAtRun: RunConfig): Run => ({
  runId: "run-1",
  startedAt: "2026-12-23T10:00:00Z",
  finishedAt: "2026-12-23T10:00:01Z",
  result: "finished",
  lastStep: "action/1",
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
  steps: ["trigger/0", "action/0", "action/1"].map((path) => ({
    path,
    at: "2026-12-23T10:00:00Z",
    result: null,
    error: null,
  })),
});

const historyOf = (todaysConfig: Raw, configAtRun: RunConfig): RunHistory => ({
  entityId: entry.entityId,
  storedTraces: 5,
  todaysConfig,
  runs: [runOf(configAtRun)],
});

/** An answer the test lets arrive when it wants. */
function later(): { promise: Promise<RunHistory>; arrive: (value: RunHistory) => void } {
  let arrive: (value: RunHistory) => void = () => undefined;
  const promise = new Promise<RunHistory>((resolve) => {
    arrive = resolve;
  });
  return { promise, arrive };
}

const flowOf = (config: Raw) => ({
  entityId: entry.entityId,
  kind: "automation" as const,
  config,
  entityNames: {},
  isEditable: true,
});

/** The tab with run-1 of version 1 on it, compared with version 1 like the backend does. */
async function mountTab() {
  const editor = useEditorStore();
  editor.flow = flowOf(V1);
  api.runs.mockResolvedValueOnce(historyOf(V1, "current"));
  const traces = useTracesStore();
  await traces.load(entry.entityId);
  traces.showOnFlow("run-1");

  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  const tab = mount(EntryFlowTab, {
    props: { entry, displayFlow: null, catalog: null, isTechnicalDetailsVisible: false },
    global: { plugins: [i18n], stubs: { BatteryHint: true, teleport: true } },
  });
  // The block texts need a component around them
  let texts = {} as FlowTexts;
  const Texts = defineComponent({
    setup() {
      texts = useFlowTexts().value;
      return () => null;
    },
  });
  mount(Texts, { global: { plugins: [i18n] } });
  const displayOf = (config: Raw): DisplayFlow =>
    toDisplayFlow({ catalog: null, texts, flow: flowOf(config) });
  await tab.setProps({ displayFlow: displayOf(V1) });
  return { tab, editor, traces, displayOf };
}

const marks = (tab: ReturnType<typeof mount>): number => tab.findAll(".flow-block-run-note").length;
const bar = (tab: ReturnType<typeof mount>): string => tab.find(".run-overlay__text").text();

beforeEach(() => {
  setActivePinia(createPinia());
  api.runs.mockReset();
});

/**
 * Right after a save or a change in HA the flow tab shows the new flow before the runs are read
 * again; and the editor shows unsaved edits. A run must not lie on those blocks, moved by one
 * (0.17.3, counter-review of old runs, finding 1).
 */
describe("EntryFlowTab, a run only on the flow it was compared with", () => {
  it("marks the blocks while the runs were compared with the flow shown", async () => {
    const { tab } = await mountTab();

    expect(marks(tab)).toBe(3);
    expect(bar(tab)).toContain(de.history.overlay.text);
  });

  it("marks nothing right after a save until the runs are read again, then follows them", async () => {
    const { tab, editor, displayOf } = await mountTab();
    const answer = later();
    api.runs.mockReturnValueOnce(answer.promise);

    // What save() does with HA's answer: the new flow is shown at once
    editor.flow = flowOf(V2);
    await tab.setProps({ displayFlow: displayOf(V2) });

    expect(api.runs).toHaveBeenCalledTimes(2);
    expect(marks(tab)).toBe(0);
    expect(bar(tab)).toContain(de.history.loading);

    answer.arrive(historyOf(V2, "older"));
    await flushPromises();

    expect(marks(tab)).toBe(0);
    expect(bar(tab)).toContain(de.history.configAtRun.older);
  });

  it("marks nothing while HA still hands out the flow before the save, and asks only once", async () => {
    const { tab, editor, displayOf } = await mountTab();
    // HA reloads the saved flow in the background: compared with version 1, the run is current
    api.runs.mockResolvedValueOnce(historyOf(V1, "current"));

    editor.flow = flowOf(V2);
    await tab.setProps({ displayFlow: displayOf(V2) });
    await flushPromises();

    expect(api.runs).toHaveBeenCalledTimes(2);
    expect(marks(tab)).toBe(0);
    expect(bar(tab)).toContain(de.history.configAtRun.older);
  });

  it("marks again once the runs were read with a new flow that moves no block", async () => {
    const { tab, editor, displayOf } = await mountTab();
    const renamed = { ...V1, alias: "Hall", mode: "restart" };

    editor.flow = flowOf(renamed);
    await tab.setProps({ displayFlow: displayOf(renamed) });
    await flushPromises();

    // The head moves no block: nothing to read again
    expect(api.runs).toHaveBeenCalledTimes(1);
    expect(marks(tab)).toBe(3);
  });

  it("marks nothing on unsaved edits of the blocks and says why", async () => {
    const { tab, editor, displayOf } = await mountTab();

    editor.applyChange({
      type: "insert",
      listPath: ["actions"],
      item: { action: "notify.notify" },
    });
    await tab.setProps({ displayFlow: displayOf(editor.editedFlow?.config ?? {}) });

    expect(marks(tab)).toBe(0);
    expect(bar(tab)).toContain(de.history.configAtRun.unsaved);
  });

  it("keeps the marks on an unsaved edit of the name: it moves no block", async () => {
    const { tab, editor } = await mountTab();

    editor.applyChange({ type: "set", path: ["alias"], value: "Hall" });
    await flushPromises();

    expect(editor.isDirty).toBe(true);
    expect(marks(tab)).toBe(3);
  });
});
