// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { DisplayFlow, FlowKind } from "@/types/editor";

import FlowView from "../FlowView.vue";

const add = { listPath: ["actions"], section: "action" } as never;

function flowWith(mode: string): DisplayFlow {
  return {
    mode,
    triggers: [],
    conditions: [],
    actions: [],
    add: { triggers: add, conditions: add, actions: add },
  } as DisplayFlow;
}

function mountView({
  mode = "single",
  isEditable,
  isRecipe = false,
  kind = "automation",
  ownMode = null,
}: {
  mode?: string;
  isEditable: boolean;
  isRecipe?: boolean;
  kind?: FlowKind;
  ownMode?: string | null;
}) {
  return mount(FlowView, {
    props: {
      entityId: "automation.licht",
      flow: flowWith(mode),
      kind,
      isLoading: false,
      hasError: false,
      isEditable,
      isTechnicalDetailsVisible: false,
      catalog: null,
      areaId: null,
      isRecipe,
      ownMode,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

/** The row's buttons: label, whether chosen, whether it can be clicked. */
function rowOf(view: ReturnType<typeof mountView>) {
  return view.findAll(".flow-view__bar [role=radio]").map((button) => ({
    label: button.text(),
    isOn: button.attributes("aria-checked") === "true",
    isDisabled: button.attributes("disabled") !== undefined,
  }));
}

beforeEach(() => setActivePinia(createPinia()));

describe("FlowView, the row 'Wird sie erneut ausgelöst …' (0.17.0 demo finding 2)", () => {
  it("lets an own blueprint change the mode, as an automation does", async () => {
    const view = mountView({ mode: "restart", isEditable: true, isRecipe: true });

    expect(view.find(".flow-view__bar-label").text()).toBe(de.flow.mode.automation);
    expect(rowOf(view)).toEqual([
      { label: "Ignorieren", isOn: false, isDisabled: false },
      { label: "Neu starten", isOn: true, isDisabled: false },
      { label: "Einreihen", isOn: false, isDisabled: false },
      { label: "Parallel", isOn: false, isDisabled: false },
    ]);
    expect(view.find("[data-mode-note]").exists()).toBe(false);

    await view.findAll(".flow-view__bar [role=radio]")[2]?.trigger("click");

    expect(view.emitted("change")).toEqual([[{ type: "set", path: ["mode"], value: "queued" }]]);
  });

  it("shows an imported blueprint's or a blueprint automation's mode read-only, set by the blueprint", async () => {
    const view = mountView({ mode: "parallel", isEditable: false, isRecipe: true });

    expect(rowOf(view).map((item) => [item.isOn, item.isDisabled])).toEqual([
      [false, true],
      [false, true],
      [false, true],
      [true, true],
    ]);
    expect(view.find("[data-mode-note]").text()).toBe(de.flow.mode.byBlueprint);
    // The page says what it is: no extra read-only banner
    expect(view.find(".flow-view__banner").exists()).toBe(false);

    await view.findAll(".flow-view__bar [role=radio]")[0]?.trigger("click");
    expect(view.emitted("change")).toBeUndefined();
  });

  it("says HA's default (Ignorieren) for a file without a mode, and the script words", () => {
    const view = mountView({ isEditable: false, isRecipe: true, kind: "script" });

    expect(view.find(".flow-view__bar-label").text()).toBe(de.flow.mode.script);
    expect(rowOf(view).find((item) => item.isOn)?.label).toBe("Ignorieren");
  });

  it("shows an automation's own mode beside its blueprint, read-only, as its own value", () => {
    const view = mountView({
      mode: "restart",
      isEditable: false,
      isRecipe: true,
      ownMode: "parallel",
    });

    expect(rowOf(view).find((item) => item.isOn)?.label).toBe("Parallel");
    expect(rowOf(view).every((item) => item.isDisabled)).toBe(true);
    expect(view.find("[data-mode-note]").text()).toBe(de.flow.mode.ownValue.automation);
  });

  it("says so for a script too", () => {
    const view = mountView({
      isEditable: false,
      isRecipe: true,
      kind: "script",
      ownMode: "queued",
    });

    expect(view.find("[data-mode-note]").text()).toBe(de.flow.mode.ownValue.script);
  });

  it("keeps a plain automation's row without the blueprint note", () => {
    const view = mountView({ isEditable: false });

    expect(view.find(".flow-view__bar").exists()).toBe(true);
    expect(view.find("[data-mode-note]").exists()).toBe(false);
  });
});
