// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import FlowView from "@/components/flow/FlowView.vue";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { inputRef, type Raw } from "@/core/blueprints/import/tree";
import { emptyRecipe, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { Run } from "@/services/tracesService";
import { useBlueprintFillStore, type FillSession } from "@/stores/blueprintFillStore";
import { useEditorStore } from "@/stores/editorStore";
import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { DisplayFlow } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import { toDisplayFlow, type FlowTexts } from "@/utils/flow/toDisplayFlow";

import EntryFlowTab from "../EntryFlowTab.vue";

const entry = { entityId: "automation.hall_light", kind: "automation" } as Entry;

const on = (name: string): Raw => ({ action: "light.turn_on", target: { entity_id: name } });
const steps: Ingredient = {
  key: "steps",
  name: "Danach",
  description: "",
  selector: { kind: "action", options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: [],
};
/** A "Wenn / Dann" and a fixed step, a place as a plain item of the list, one more fixed step. */
const when = {
  if: [{ condition: "state", entity_id: "light.hall", state: "off" }],
  // oxlint-disable-next-line unicorn/no-thenable
  then: [on("light.hall")],
};
const recipe: Recipe = {
  ...emptyRecipe("automation"),
  name: "Hall",
  ingredients: [steps],
  flow: {
    triggers: [{ trigger: "state", entity_id: "binary_sensor.hall", to: "on" }],
    actions: [when, on("light.stairs"), inputRef("steps"), on("light.door")],
  },
};
/** What HA hands out for the automation: the place holds two own steps. */
const RAN: Raw = {
  alias: "Hall light",
  triggers: [{ trigger: "state", entity_id: "binary_sensor.hall", to: "on" }],
  actions: [when, on("light.stairs"), [on("light.one"), on("light.two")], on("light.door")],
};

const run: Run = {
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
  configAtRun: "current",
  steps: [
    { path: "trigger/0", result: null },
    { path: "action/0", result: { choice: "then" } },
    { path: "action/0/if/condition/0", result: { result: true } },
    { path: "action/0/then/0", result: null },
    { path: "action/1", result: null },
  ].map((step) => ({ ...step, at: "2026-12-23T10:00:00Z", error: null })),
};

let texts: FlowTexts;
/** Stands in for the values view: the blueprint's flow in the app's flow view, without a run. */
const ValuesStub = defineComponent({
  name: "BlueprintValuesView",
  setup() {
    texts = useFlowTexts().value;
    const flow = computed(() =>
      recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts }),
    );
    return () =>
      h(FlowView, {
        entityId: entry.entityId,
        flow: flow.value,
        kind: "automation",
        isLoading: false,
        hasError: false,
        isEditable: false,
        isTechnicalDetailsVisible: false,
        catalog: null,
        areaId: null,
        isRecipe: true,
      });
  },
});

function ranFlowOf(config: Raw): DisplayFlow {
  return toDisplayFlow({
    catalog: null,
    texts,
    flow: {
      entityId: entry.entityId,
      kind: "automation",
      config,
      entityNames: {},
      isEditable: false,
    },
  });
}

/**
 * The tab with `shown` on the flow; `blueprint` null for an automation of its own (the tab shows
 * HA's flow in the flow view).
 */
function mountTab(
  config: Raw = RAN,
  { shown = run, blueprint = "homeace/hall.yaml" }: { shown?: Run; blueprint?: string | null } = {},
) {
  useEditorStore().flow = {
    entityId: entry.entityId,
    kind: "automation",
    config,
    entityNames: {},
    isEditable: false,
    ...(blueprint ? { blueprint } : {}),
  };
  const traces = useTracesStore();
  // The runs were compared with the flow shown
  traces.current = { entityId: entry.entityId, storedTraces: 5, todaysConfig: config, runs: [shown] };
  traces.showOnFlow(shown.runId);
  useBlueprintFillStore().setEntrySession({
    recipe,
    values: {},
    marked: null,
    isEntry: true,
    entityId: entry.entityId,
  } as unknown as FillSession);

  const tab = mount(EntryFlowTab, {
    props: { entry, displayFlow: null, catalog: null, isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { BatteryHint: true, BlueprintValuesView: ValuesStub, teleport: true },
    },
  });
  return { tab, ranFlow: ranFlowOf(config) };
}

const markOf = (tab: ReturnType<typeof mount>, id: string): string | null =>
  tab.find(`[data-block-id="${id}"] > .flow-block-run-note`).exists()
    ? tab.find(`[data-block-id="${id}"] > .flow-block-run-note`).text()
    : null;

beforeEach(() => setActivePinia(createPinia()));

describe("EntryFlowTab, a run on the flow of an entry made from a blueprint (0.17.3, Fund 55)", () => {
  it("marks the blueprint's blocks before a place, and nothing from the place on", async () => {
    const { tab, ranFlow } = mountTab();
    await tab.setProps({ displayFlow: ranFlow });

    expect(markOf(tab, "triggers.0")).toBe(de.history.status.fired);
    expect(markOf(tab, "actions.0")).toBe(de.history.status.branchThen);
    expect(markOf(tab, "actions.0.then.0")).toBe(de.history.status.done);
    expect(markOf(tab, "actions.1")).toBe(de.history.status.done);
    expect(markOf(tab, "actions.2")).toBeNull();
    expect(markOf(tab, "actions.3")).toBeNull();
  });

  it("opens a folded block of the blueprint's flow that the run reached", async () => {
    const folds = useFlowFoldsStore();
    folds.setFolded({ flowId: entry.entityId, places: ["actions.0"] });
    const { tab, ranFlow } = mountTab();
    await tab.setProps({ displayFlow: ranFlow });

    expect([...folds.openedOf(entry.entityId)]).toEqual(["actions.0"]);
  });

  it("says in the bar that blocks without a mark could not be matched", async () => {
    const { tab, ranFlow } = mountTab();
    await tab.setProps({ displayFlow: ranFlow });

    const bar = tab.find(".run-overlay__text").text();
    expect(bar).toContain(de.history.overlay.text);
    expect(bar).toContain(de.history.overlay.placesOpen);
  });

  it("marks nothing and says why when HA runs own actions beside the blueprint", async () => {
    const { tab, ranFlow } = mountTab({ ...RAN, actions: [on("light.own")] });
    await tab.setProps({ displayFlow: ranFlow });

    expect(tab.findAll(".flow-block-run-note")).toHaveLength(0);
    const bar = tab.find(".run-overlay__text").text();
    expect(bar).toContain(de.history.overlay.noFit);
    expect(bar).not.toContain(de.history.overlay.text);
  });

  it("claims nothing while the values view has not handed in its blueprint yet", async () => {
    const { tab, ranFlow } = mountTab();
    useBlueprintFillStore().setEntrySession(null);
    await tab.setProps({ displayFlow: ranFlow });

    expect(tab.findAll(".flow-block-run-note")).toHaveLength(0);
    expect(tab.find(".run-overlay__text").text()).toContain(de.history.overlay.text);
    expect(tab.find(".run-overlay__text").text()).not.toContain(de.history.overlay.placesOpen);
  });
});

/** A run of an older flow marks no block: HA's paths may name blocks that never ran (0.17.3). */
describe("EntryFlowTab, a run of an older flow (0.17.3, old runs)", () => {
  /** Version 2 put a step in second place; the run is from version 1 (review F1). */
  const older: Run = { ...run, configAtRun: "older" };

  it("marks no block of the blueprint and says the flow changed since", async () => {
    const { tab, ranFlow } = mountTab(RAN, { shown: older });
    await tab.setProps({ displayFlow: ranFlow });

    expect(tab.findAll(".flow-block-run-note")).toHaveLength(0);
    const bar = tab.find(".run-overlay__text").text();
    expect(bar).toContain(de.history.configAtRun.older);
    expect(bar).not.toContain(de.history.overlay.text);
    expect(bar).not.toContain(de.history.overlay.placesOpen);
  });

  it("marks the blocks of a flow of its own only for a run of today's flow", async () => {
    const own: Raw = { ...RAN, actions: [when, on("light.stairs")] };
    const current = mountTab(own, { blueprint: null });
    await current.tab.setProps({ displayFlow: current.ranFlow });
    expect(markOf(current.tab, "actions.1")).toBe(de.history.status.done);

    const { tab, ranFlow } = mountTab(own, { shown: older, blueprint: null });
    await tab.setProps({ displayFlow: ranFlow });

    expect(tab.findAll(".flow-block-run-note")).toHaveLength(0);
    expect(tab.find(".run-overlay__text").text()).toContain(de.history.configAtRun.older);
  });

  it("says HA did not tell, and marks nothing, when the run carries no flow", async () => {
    const { tab, ranFlow } = mountTab(RAN, { shown: { ...run, configAtRun: "unknown" } });
    await tab.setProps({ displayFlow: ranFlow });

    expect(tab.findAll(".flow-block-run-note")).toHaveLength(0);
    expect(tab.find(".run-overlay__text").text()).toContain(de.history.configAtRun.unknown);
  });
});
