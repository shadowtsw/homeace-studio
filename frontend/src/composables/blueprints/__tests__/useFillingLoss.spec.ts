// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { BlueprintRead } from "@/stores/blueprintsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import type { FillingMove } from "@/types/blueprintVersions";
import { TARGET_HINT, type TargetHint } from "@/utils/blueprints/versionTargets";

import { useFillingLoss } from "../useFillingLoss";

const ingredient = (key: string, name: string, field: string) =>
  ({ key, name, field, selector: { kind: "object", options: {} } }) as unknown as Ingredient;

const target = { domain: "automation" as const, path: "homeace/heizung.yaml" };
const stored = { domain: "automation" as const, path: "homeace/heizung_v1.yaml" };

function setup(hints: TargetHint[]) {
  const blueprints = useBlueprintsStore();
  const old = { ingredients: [ingredient("before", "Vorher", "slot")] } as unknown as Recipe;
  vi.spyOn(blueprints, "readOf").mockReturnValue({
    status: "ok",
    view: { checked: { isOk: true, recipe: old } },
  } as unknown as BlueprintRead);
  const filling = ref<FillingMove | null>({ entityId: "automation.bad", target, number: 3, hints });
  let losses!: ReturnType<typeof useFillingLoss>;
  const Host = defineComponent({
    setup() {
      losses = useFillingLoss({
        filling,
        stored: ref(stored),
        saved: ref({ before: [{ action: "light.turn_on" }], after: [] }),
        // The newest version still has "after", no longer "before"
        ingredientOf: (key) => (key === "after" ? ingredient("after", "Danach", "slot") : null),
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { losses, filling };
}

describe("useFillingLoss (Wert eintragen …: own steps that stop once it moves)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  // Session 140 continued: the page after "Wert eintragen …" says what its row in the dialog said
  it("names own steps asking for a trigger ID the newest version lacks, beside lost places", () => {
    const { losses } = setup([
      { kind: TARGET_HINT.missing, names: ["Lampe"] },
      { kind: TARGET_HINT.lostAsks, names: ["Danach"], ids: ["fenster_auf"] },
    ]);

    expect(losses.value).toEqual([
      {
        kind: "lostSteps",
        text: "„Vorher“: die eigenen Schritte hier gibt es in Version 3 nicht mehr, sie fallen beim Umstellen weg. Der Stand davor bleibt in den Versionen der Automation.",
      },
      {
        kind: "lostAsks",
        text: "„Danach“: die eigenen Schritte hier fragen nach „fenster_auf“. In Version 3 hat kein Auslöser diese ID, sie laufen nach dem Umstellen nicht mehr. Der Stand davor bleibt in den Versionen der Automation.",
      },
    ]);
  });

  it("says nothing while not filling in", () => {
    const { losses, filling } = setup([
      { kind: TARGET_HINT.lostAsks, names: ["Danach"], ids: ["fenster_auf"] },
    ]);
    filling.value = null;

    expect(losses.value).toEqual([]);
  });
});
