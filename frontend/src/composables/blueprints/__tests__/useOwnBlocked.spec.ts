// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { inputRef } from "@/core/blueprints/import/tree";
import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { EditorCatalog } from "@/types/editor";

import { useOwnBlocked } from "../useOwnBlocked";

const recipeWith = (parts: Partial<Recipe>): Recipe =>
  ({
    domain: "automation",
    name: "Licht",
    description: "",
    author: "",
    sourceUrl: "",
    ingredients: [],
    sections: [],
    flow: {},
    ...parts,
  }) as unknown as Recipe;

/** The save line's reason for a recipe; `missing` are the fixed values without a value. */
function reasonFor(recipe: Recipe, missing: string[] = []) {
  const draft = ref({ recipe, missing } as unknown as OwnDraft);
  let reason!: ReturnType<typeof useOwnBlocked>;
  const Host = defineComponent({
    setup() {
      reason = useOwnBlocked(computed(() => draft.value));
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

  return { reason, draft };
}

const template = { condition: "template" };
const ownSteps = {
  key: "own",
  name: "Eigene Schritte",
  description: "",
  selector: { kind: "action", options: {} },
  field: "slot",
  role: "optional",
  section: null,
};

describe("an own blueprint with a step that is not filled in (0.17.2, Fund 73)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("names the step, and lets save once it is filled in", () => {
    const { reason, draft } = reasonFor(recipeWith({ flow: { conditions: [template] } }));
    expect(reason.value).toBe("Im Ablauf ist „Template“ noch nicht ausgefüllt.");

    const filled = { ...template, value_template: "{{ is_state('sun.sun', 'above_horizon') }}" };
    draft.value = {
      ...draft.value,
      recipe: recipeWith({ flow: { conditions: [filled] } }),
    };
    expect(reason.value).toBeNull();
  });

  it("finds it in a branch and counts several", () => {
    // oxlint-disable-next-line unicorn/no-thenable
    const branch = { if: [template], then: [{ wait_for_trigger: [{ trigger: "state" }] }] };
    const { reason } = reasonFor(recipeWith({ flow: { actions: [branch] } }));
    expect(reason.value).toBe("Im Ablauf sind 2 Schritte noch nicht ausgefüllt.");
  });

  it("names the place whose default holds the step", () => {
    const recipe = recipeWith({
      flow: { actions: [{ sequence: inputRef("own") }] },
      ingredients: [{ ...ownSteps, default: [template] }] as Recipe["ingredients"],
    });
    expect(reasonFor(recipe).reason.value).toBe(
      "In der Vorgabe von „Eigene Schritte“ ist „Template“ noch nicht ausgefüllt.",
    );
  });

  it("asks HA's catalog for the kinds HA describes itself", () => {
    const recipe = recipeWith({ flow: { triggers: [{ trigger: "light.turned_on" }] } });
    expect(reasonFor(recipe).reason.value).toBeNull();

    const entry = { name: "Licht eingeschaltet", fields: {}, target: {} };
    useEditorStore().catalogs = {
      en: { triggers: { "light.turned_on": entry }, conditions: {}, actions: {} },
    } as unknown as Record<string, EditorCatalog>;
    expect(reasonFor(recipe).reason.value).toMatch(/„Licht eingeschaltet“ noch nicht ausgefüllt/);
  });

  it("says nothing about what HA takes", () => {
    const actions = [{ action: "light.turn_on" }, { stop: "" }, { action: "notify.unknown" }];
    const conditions = [{ ...template, value_template: "" }];
    expect(reasonFor(recipeWith({ flow: { conditions, actions } })).reason.value).toBeNull();
  });
});
