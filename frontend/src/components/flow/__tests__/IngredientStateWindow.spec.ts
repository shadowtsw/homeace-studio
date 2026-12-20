// @vitest-environment jsdom
// The value window at an ingredient of an own blueprint (0.17.0, Fund 43): what it offers, and what
// a typed word of the UI language becomes. From the recipe's flow to what "Übernehmen" sends.
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { ChipEdit, DisplayBlock, EntityOption, StateWords } from "@/types/editor";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import ChipEditorPopover from "../ChipEditorPopover.vue";

vi.mock("@/services/editorService", async (importOriginal) => {
  const actual = await importOriginal<object>();

  return {
    ...actual,
    fetchAttributes: vi.fn<() => Promise<Record<string, string[]>>>().mockResolvedValue({}),
  };
});

window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;

const GERMAN: StateWords = {
  binary_sensor: { on: "Ein", off: "Aus" },
  "binary_sensor.motion": { on: "Erkannt", off: "Frei" },
  climate: { off: "Aus", heat: "Heizbetrieb" },
  "climate:fan_mode": { auto: "Auto", high: "Hoch" },
  sensor: { on: "Ein", off: "Aus" },
};
const ENGLISH: StateWords = {
  binary_sensor: { on: "On", off: "Off" },
  "binary_sensor.motion": { on: "Detected", off: "Clear" },
};
const ATTRIBUTES: StateWords = {
  climate: { fan_mode: "Lüftermodus", hvac_modes: "Betriebsarten" },
};
const ENTITIES = [
  { entityId: "binary_sensor.bad_bewegung", state: "off", statePlaces: ["binary_sensor.motion"] },
].map((entity) => ({ options: null, ...entity }) as EntityOption);

const MOTION = { filter: [{ domain: "binary_sensor", device_class: "motion" }] };
const CLIMATE = { filter: [{ domain: "climate" }] };

type Raw = Record<string, unknown>;

function recipeOf({ options, flow, extra }: { options: Raw; flow: Raw; extra?: object }): Recipe {
  const thing = {
    key: "bad",
    name: "Bad-Bewegung-Gruppe",
    description: "",
    selector: { kind: "entity", options },
    field: "thing",
    role: "required",
    section: null,
    ...extra,
  } as Ingredient;

  return {
    formatVersion: 1,
    domain: "automation",
    name: "XIAOMI",
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    sections: [],
    ingredients: [thing],
    flow: { mode: "single", triggers: [], conditions: [], actions: [], ...flow },
  } as Recipe;
}

const texts = {
  titles: {},
  labels: {},
  choices: {},
  variants: { is: "ist", isNot: "ist nicht" },
  anyState: "beliebig",
  locale: "de",
} as unknown as FlowTexts;

/** Every value window of a recipe's flow: its chips, the quiet line and "+ Option", nested ones too. */
function windowsOf(recipe: Recipe): ChipEdit[] {
  const flow = recipeDisplayFlow({ recipe, entityNames: {}, texts, catalog: null });
  const of = (block: DisplayBlock): ChipEdit[] => [
    ...[...block.chips, ...block.defaults].flatMap((chip) => (chip.edit ? [chip.edit] : [])),
    ...block.addable,
    ...block.branches.flatMap((branch) => branch.blocks.flatMap(of)),
  ];

  return [...flow.triggers, ...flow.conditions, ...flow.actions].flatMap(of);
}

function windowAt(recipe: Recipe, path: string): ChipEdit {
  const found = windowsOf(recipe).find((edit) => edit.path.join(".") === path);
  if (!found) throw new Error(`no value window at ${path}`);
  return found;
}

function open(edit: ChipEdit, locale: "de" | "en" = "de") {
  const pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = locale;
  const catalog = { triggers: {}, conditions: {}, actions: {}, attributes: ATTRIBUTES };
  useEditorStore().catalogs = {
    de: { ...catalog, states: GERMAN },
    en: { ...catalog, states: ENGLISH },
  };
  useLookupsStore().entities = ENTITIES;
  useLookupsStore().loadEntities = async () => undefined;
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { de: {}, en: {} },
    missingWarn: false,
    fallbackWarn: false,
  });
  const wrapper = mount(ChipEditorPopover, {
    props: {
      edit,
      anchor: document.body,
      isTechnicalDetailsVisible: false,
      usedIds: [],
      areaId: null,
    },
    global: { plugins: [pinia, i18n], stubs: { teleport: true } },
  });
  const offered = () => wrapper.findAll(".chip-editor__suggestion:not(.values-editor__any)");

  return {
    offered: () => offered().map((item) => item.text()),
    pick: (label: string) =>
      offered()
        .find((item) => item.text() === label)!
        .trigger("click"),
    chosen: () => wrapper.findAll(".values-editor__item").map((item) => item.text()),
    type: (text: string) => wrapper.get(".values-editor__new input").setValue(text),
    apply: () => wrapper.get(".btn--primary").trigger("click"),
    sent: () => wrapper.emitted("apply")?.map(([value]) => value) ?? [],
  };
}

const isMotion = (state?: unknown): Raw => ({
  conditions: [{ condition: "state", entity_id: inputRef("bad"), ...(state ? { state } : {}) }],
});
const motionCondition = (state?: unknown): ChipEdit =>
  windowAt(recipeOf({ options: MOTION, flow: isMotion(state) }), "conditions.0.state");

describe("the state window at a motion sensor ingredient", () => {
  it("offers HA's words, and a click on one sends the state", async () => {
    const view = open(motionCondition());
    expect(view.offered()).toEqual(["Erkannt", "Frei"]);
    await view.pick("Erkannt");
    await view.apply();
    expect(view.sent()).toEqual(["on"]);
  });

  it("turns a typed word into its state, whatever its capitals", async () => {
    for (const [typed, state] of [
      ["Erkannt", "on"],
      ["frei", "off"],
      ["on", "on"],
      ["off", "off"],
    ] as const) {
      const view = open(motionCondition());
      await view.type(typed);
      await view.apply();
      expect(view.sent()).toEqual([state]);
    }
  });

  it("takes the words of the UI language, not those of another", async () => {
    const view = open(motionCondition(), "en");
    expect(view.offered()).toEqual(["Detected", "Clear"]);
    await view.type("Detected");
    await view.apply();
    expect(view.sent()).toEqual(["on"]);

    const german = open(motionCondition(), "de");
    await german.type("Detected");
    await german.apply();
    expect(german.sent()).toEqual(["Detected"]);
  });

  it("reads a stored state as its word", () => {
    expect(open(motionCondition("on")).chosen()).toEqual(["Erkannt"]);
  });

  it("does the same at a trigger: from, to, and what must not be", async () => {
    const trigger = { trigger: "state", entity_id: inputRef("bad"), to: "on", not_from: ["off"] };
    const recipe = recipeOf({ options: MOTION, flow: { triggers: [trigger] } });
    for (const field of ["to", "not_from"]) {
      const edit = windowAt(recipe, `triggers.0.${field}`);
      expect(open(edit).offered()).toEqual(["Erkannt", "Frei"]);
      // "ist" and "ist nicht" are two editors of one window
      expect(edit.variants?.map(({ editor }) => editor)).toEqual(
        edit.variants?.map(() =>
          expect.objectContaining({
            stateOf: expect.objectContaining({
              entityIds: [],
              places: [["binary_sensor.motion", "binary_sensor"]],
            }),
          }),
        ),
      );
      expect(edit.variants).toHaveLength(2);
    }
  });

  it("does the same in nested blocks and in a wait", () => {
    const condition = { condition: "state", entity_id: inputRef("bad"), state: "on" };
    const trigger = { trigger: "state", entity_id: inputRef("bad"), to: "on" };
    const recipe = recipeOf({
      options: MOTION,
      flow: {
        actions: [
          {
            choose: [{ conditions: [{ condition: "or", conditions: [condition] }], sequence: [] }],
          },
          { wait_for_trigger: [trigger] },
          { repeat: { until: [condition], sequence: [] } },
        ],
      },
    });
    const paths = [
      "actions.0.choose.0.conditions.0.conditions.0.state",
      "actions.1.wait_for_trigger.0.to",
      "actions.2.repeat.until.0.state",
    ];
    for (const path of paths) {
      expect(open(windowAt(recipe, path)).offered()).toEqual(["Erkannt", "Frei"]);
    }
  });

  it("leaves no window with a marker in place of an entity", () => {
    const trigger = { trigger: "state", entity_id: inputRef("bad"), to: "on" };
    const recipe = recipeOf({ options: MOTION, flow: { ...isMotion("on"), triggers: [trigger] } });
    const editors = windowsOf(recipe).flatMap((edit) => [
      edit.editor,
      ...(edit.variants ?? []).map((variant) => variant.editor),
    ]);
    expect(editors.length).toBeGreaterThan(4);
    expect(JSON.stringify(editors)).not.toContain("homeace_input.");
  });

  it("uses the default entity where the ingredient has one", () => {
    const recipe = recipeOf({
      options: MOTION,
      flow: isMotion(),
      extra: { default: "binary_sensor.bad_bewegung" },
    });
    expect(open(windowAt(recipe, "conditions.0.state")).offered()).toEqual(["Erkannt", "Frei"]);
  });
});

describe("the state window at other ingredients", () => {
  const at = (options: Raw, condition: Raw, field: string): ChipEdit =>
    windowAt(
      recipeOf({
        options,
        flow: {
          conditions: [{ condition: "state", entity_id: inputRef("bad"), ...condition }],
        },
      }),
      `conditions.0.${field}`,
    );

  it("offers nothing where the ingredient can be anything, and keeps what is typed", async () => {
    const view = open(at({}, {}, "state"));
    expect(view.offered()).toEqual([]);
    await view.type("Erkannt");
    await view.apply();
    expect(view.sent()).toEqual(["Erkannt"]);
  });

  it("keeps a typed word at a sensor: its state can be any text", async () => {
    const view = open(at({ filter: [{ domain: "sensor" }] }, {}, "state"));
    expect(view.offered()).toEqual([]);
    await view.type("Ein");
    await view.apply();
    expect(view.sent()).toEqual(["Ein"]);
  });

  it("offers the names of attributes, and a typed name becomes the attribute", async () => {
    const edit = at(CLIMATE, { attribute: "x", state: "y" }, "attribute");
    expect(open(edit).offered()).toContain("Lüftermodus");
    const view = open(edit);
    await view.type("lüftermodus");
    await view.apply();
    expect(view.sent()).toEqual(["fan_mode"]);
  });

  it("offers the values of an attribute HA has words for", async () => {
    const view = open(at(CLIMATE, { attribute: "fan_mode", state: "auto" }, "state"));
    expect(view.offered()).toEqual(["Auto", "Hoch"]);
    expect(view.chosen()).toEqual(["Auto"]);
  });
});
