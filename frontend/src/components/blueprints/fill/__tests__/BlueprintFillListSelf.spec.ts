// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";

import BlueprintFillList from "../BlueprintFillList.vue";

/** A tile that takes automations or scripts, e.g. "Danach ausführen". */
const field = (domain: string): Ingredient =>
  ({
    key: "then_run",
    name: "Danach ausführen",
    description: "",
    selector: { kind: "entity", options: { filter: [{ domain }] } },
    field: "thing",
    role: "optional",
    section: null,
    default: null,
  }) as unknown as Ingredient;

const entity = (entityId: string, name: string) => ({
  entityId,
  name,
  shortName: name,
  domain: entityId.split(".")[0],
  state: "on",
  unit: null,
  deviceClass: null,
  options: null,
  areaId: null,
  categoryPath: null,
});

/** The values of a finished entry (A4) with the tile marked; what reaches HA is counted. */
function setupEntry(ownId: string, values: Record<string, unknown> = {}) {
  const domain = ownId.startsWith("script.") ? "script" : "automation";
  const recipe = { domain, ingredients: [field(domain)], sections: [] } as unknown as Recipe;
  const written: unknown[] = [];
  useBlueprintFillStore().setEntrySession({
    recipe,
    values,
    marked: "then_run",
    setValue: (_key: string, value: unknown) => written.push(value),
    mark: () => undefined,
    isEntry: true,
    entityId: ownId,
  });
  useLookupsStore().entities = [
    entity("automation.door", "Tür offen"),
    entity("automation.garden", "Garten"),
    entity("script.night", "Nachtmodus"),
    entity("script.morning", "Morgen"),
  ] as unknown as ReturnType<typeof useLookupsStore>["entities"];
  useStudioStore().category = CATEGORY_FILTER.all;
  const wrapper = mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, written };
}

// Fund 97 (owner 21.12.): dragging the open entry onto a tile of its own values is refused since
// 0.17.1 ("Das ist diese Automation selbst."); a click in the list put it in without a word.
describe("the open entry in the list of one of its tiles (0.17.3, Fund 97)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("is pale with its label, and a click says why and puts nothing in", async () => {
    const { wrapper, written } = setupEntry("automation.door");
    const row = wrapper.get('[data-fill-candidate="automation.door"]');

    expect(row.attributes("aria-disabled")).toBe("true");
    expect(row.get("[data-fill-self]").text()).toBe("diese Automation");

    await row.trigger("click");
    expect(written).toEqual([]);
    expect(row.get("[data-blocked-reason]").text()).toBe("Das ist diese Automation selbst.");
  });

  it("leaves every other row as it was", async () => {
    const { wrapper, written } = setupEntry("automation.door");
    const other = wrapper.get('[data-fill-candidate="automation.garden"]');

    expect(other.attributes("aria-disabled")).toBeUndefined();
    expect(other.find("[data-fill-self]").exists()).toBe(false);
    await other.trigger("click");
    expect(written).toEqual(["automation.garden"]);
  });

  it("names a script as such", async () => {
    const { wrapper } = setupEntry("script.night");
    const row = wrapper.get('[data-fill-candidate="script.night"]');

    expect(row.get("[data-fill-self]").text()).toBe("dieses Skript");
    await row.trigger("click");
    expect(row.get("[data-blocked-reason]").text()).toBe("Das ist dieses Skript selbst.");
  });

  it("keeps a stored value that names the entry itself: the click takes nothing out", async () => {
    const { wrapper, written } = setupEntry("automation.door", { then_run: "automation.door" });
    const row = wrapper.get('[data-fill-candidate="automation.door"]');

    expect(row.attributes("aria-pressed")).toBe("true");
    await row.trigger("click");
    expect(written).toEqual([]);
  });
});
