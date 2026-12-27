// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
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

// The fill list differs from HA's own picker in one point, and says so (owner 23.12.)
describe("the two quiet sentences about groups (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const motion = {
    key: "motion",
    name: "Melder",
    description: "",
    selector: {
      kind: "entity",
      options: { filter: [{ domain: "binary_sensor", device_class: "motion" }] },
    },
    field: "thing",
    role: "required",
    section: null,
  } as unknown as Ingredient;
  const sensor = (entityId: string, name: string, extra: Record<string, unknown>) => ({
    ...entity(entityId, name),
    integration: "group",
    deviceId: null,
    ...extra,
  });
  const HALL = sensor("binary_sensor.hall", "Flur", { deviceClass: "motion", integration: "zha" });
  const DOOR = sensor("binary_sensor.door", "Tür", { deviceClass: "door", integration: "zha" });
  const FITTING = sensor("binary_sensor.fitting", "Flur-Gruppe", { memberClasses: ["motion"] });
  const MIXED = sensor("binary_sensor.mixed", "Gemischte Gruppe", {
    memberClasses: ["motion", "occupancy"],
  });
  const EMPTY = sensor("binary_sensor.empty", "Leere Gruppe", { memberClasses: [] });

  function setupMotion(entities: unknown[]) {
    const recipe = { domain: "automation", ingredients: [motion], sections: [] };
    useBlueprintFillStore().setEntrySession({
      recipe: recipe as unknown as Recipe,
      values: {},
      marked: "motion",
      setValue: () => undefined,
      mark: () => undefined,
      isEntry: true,
      entityId: "automation.door",
    });
    useLookupsStore().entities = entities as ReturnType<typeof useLookupsStore>["entities"];
    useStudioStore().category = CATEGORY_FILTER.all;
    return mount(BlueprintFillList, {
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
  }
  const showOthers = async (wrapper: ReturnType<typeof setupMotion>) => {
    const button = wrapper
      .findAll("button")
      .find((item) => item.text() === "Auch zeigen, was nicht passt");
    await button?.trigger("click");
  };

  it("a group whose members all fit is offered with what fits, and the list says why", async () => {
    const wrapper = setupMotion([HALL, DOOR, FITTING, MIXED]);

    expect(wrapper.find('[data-fill-candidate="binary_sensor.fitting"]').exists()).toBe(true);
    expect(wrapper.find('[data-fill-candidate="binary_sensor.mixed"]').exists()).toBe(false);
    expect(wrapper.get("[data-fill-groups-fit]").text()).toBe(
      "Gruppen stehen dabei, wenn alle ihre Mitglieder passen. Home Assistant selbst bietet sie hier nicht an.",
    );

    await showOthers(wrapper);
    expect(wrapper.find('[data-fill-candidate="binary_sensor.mixed"]').exists()).toBe(true);
    expect(wrapper.get("[data-fill-others-groups]").text()).toBe(
      "Eine Gruppe steht hier, wenn nicht alle ihre Mitglieder passen.",
    );
  });

  it("an empty group stands under what does not fit, with a sentence of its own", async () => {
    const wrapper = setupMotion([HALL, DOOR, EMPTY]);

    expect(wrapper.find('[data-fill-candidate="binary_sensor.empty"]').exists()).toBe(false);
    await showOthers(wrapper);
    expect(wrapper.find('[data-fill-candidate="binary_sensor.empty"]').exists()).toBe(true);
    expect(wrapper.get("[data-fill-others-empty-groups]").text()).toBe(
      "Eine Gruppe steht auch hier, wenn sie keine Mitglieder hat oder alle gelöscht oder deaktiviert sind.",
    );
    // "Not all its members fit" would not be true of it
    expect(wrapper.find("[data-fill-others-groups]").exists()).toBe(false);
  });

  it("opened stays open while a group's members change: fits for a moment, then none", async () => {
    const wrapper = setupMotion([HALL, MIXED]);
    const lookups = useLookupsStore();
    const withMixed = (memberClasses: string[]) =>
      [HALL, { ...MIXED, memberClasses }] as unknown as typeof lookups.entities;
    await showOthers(wrapper);
    expect(wrapper.find('[data-fill-candidate="binary_sensor.mixed"]').exists()).toBe(true);

    // Only the motion sensor left: it fits, nothing stands under "Passt eigentlich nicht"
    lookups.entities = withMixed(["motion"]);
    await nextTick();
    expect(wrapper.find("[data-fill-others-why]").exists()).toBe(false);

    // No members any more: back under it, still open, with the sentence for an empty group
    lookups.entities = withMixed([]);
    await nextTick();
    expect(wrapper.find('[data-fill-candidate="binary_sensor.mixed"]').exists()).toBe(true);
    expect(wrapper.find("[data-fill-others-empty-groups]").exists()).toBe(true);
    expect(wrapper.find("[data-fill-show-others]").exists()).toBe(false);
  });

  it("without such a group neither sentence is there", async () => {
    const wrapper = setupMotion([HALL, DOOR]);

    expect(wrapper.find("[data-fill-groups-fit]").exists()).toBe(false);
    await showOthers(wrapper);
    expect(wrapper.find('[data-fill-candidate="binary_sensor.door"]').exists()).toBe(true);
    expect(wrapper.find("[data-fill-others-why]").exists()).toBe(true);
    expect(wrapper.find("[data-fill-others-groups]").exists()).toBe(false);
    expect(wrapper.find("[data-fill-others-empty-groups]").exists()).toBe(false);
  });
});
