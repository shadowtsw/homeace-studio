// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { createI18n } from "vue-i18n";

import EntityPlaceForm from "@/components/entities/EntityPlaceForm.vue";
import EntryPlaceForm from "@/components/entries/detail/EntryPlaceForm.vue";
import PlaceFolderField from "@/components/entries/detail/PlaceFolderField.vue";
import de from "@/locales/de";
import type { EntityChanges, EntityProperties } from "@/types/entity";
import type { Area, Entry, EntryChanges } from "@/types/entry";

import { useEntityDisplayForm } from "../useEntityDisplayForm";
import { useEntityForm } from "../useEntityForm";
import { useEntryForm } from "../useEntryForm";

/**
 * Typed under "Eigenschaften" and not saved, while the entry gets a new entity ID in Home Assistant
 * (0.18, counter-review 284): it stays with the entry, and never lands at another one that has the
 * entity ID by now.
 */
const AREAS: Area[] = [
  { areaId: "kitchen", name: "Küche" },
  { areaId: "hall", name: "Flur" },
] as Area[];

const entry = (overrides: Partial<Entry> = {}): Entry =>
  ({
    entityId: "input_number.old",
    registryId: "one",
    kind: "helper",
    name: "Zeit",
    icon: null,
    categoryPath: null,
    labels: [],
    area: null,
    ...overrides,
  }) as unknown as Entry;

const properties = (overrides: Partial<EntityProperties> = {}): EntityProperties =>
  ({
    entityId: "light.old",
    registryId: "one",
    domain: "light",
    isInRegistry: true,
    name: null,
    originalName: "Lampe",
    displayName: "Lampe",
    icon: null,
    deviceId: null,
    areaId: null,
    hasOwnName: true,
    labelIds: [],
    display: { deviceClass: null, isDeviceClassChanged: false, unit: null, precision: null },
    ...overrides,
  }) as unknown as EntityProperties;

const global = { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] };

beforeEach(() => setActivePinia(createPinia()));

describe("the identity of an entry", () => {
  async function typedIn() {
    const source = ref(entry());
    const sent: EntryChanges[] = [];
    const form = useEntryForm({ entry: source, onSave: (changes) => sent.push(changes) });
    form.name.value = "Zeit im Bad";
    form.labelIds.value = ["bath"];
    await nextTick();
    return { source, form, sent };
  }

  it("keeps what was typed when the entry has a new entity ID", async () => {
    const { source, form, sent } = await typedIn();
    source.value = entry({ entityId: "input_number.new", icon: "mdi:clock" });
    await nextTick();

    expect(form.name.value).toBe("Zeit im Bad");
    expect(form.icon.value).toBe("mdi:clock");
    form.save();
    expect(sent).toEqual([{ name: "Zeit im Bad", labelIds: ["bath"] }]);
  });

  it("drops it when another entry has the entity ID now", async () => {
    const { source, form } = await typedIn();
    source.value = entry({ registryId: "two", name: "Andere" });
    await nextTick();

    expect(form.name.value).toBe("Andere");
    expect(form.isDirty.value).toBe(false);
  });
});

describe("the place of an entry", () => {
  const mountIt = () =>
    mount(EntryPlaceForm, {
      props: { entry: entry(), allPaths: ["Bad"], areas: AREAS, isBusy: false },
      global,
    });

  it("keeps the picked folder when the entry has a new entity ID", async () => {
    const wrapper = mountIt();
    const folder = wrapper.getComponent(PlaceFolderField);
    folder.vm.$emit("update:modelValue", "Bad");
    await wrapper.setProps({ entry: entry({ entityId: "input_number.new" }) });

    expect(folder.props("modelValue")).toBe("Bad");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("move")).toEqual([["Bad"]]);
  });

  it("drops it when another entry has the entity ID now", async () => {
    const wrapper = mountIt();
    const folder = wrapper.getComponent(PlaceFolderField);
    folder.vm.$emit("update:modelValue", "Bad");
    await wrapper.setProps({ entry: entry({ registryId: "two" }) });

    expect(folder.props("modelValue")).toBe("");
  });
});

describe("a plain entity", () => {
  const noSave = () => Promise.resolve(null);

  it.each([
    ["keeps what was typed", { entityId: "light.new" }, "Leselampe"],
    ["drops it for another one with its entity ID", { registryId: "two" }, ""],
  ])("identity: %s", async (_, now, name) => {
    const source = ref(properties());
    const form = useEntityForm({ properties: source, onSave: noSave });
    form.name.value = "Leselampe";
    source.value = properties(now);
    await nextTick();

    expect(form.name.value).toBe(name);
  });

  it("identity: a save that is answered under the new entity ID leaves nothing unsaved", async () => {
    const source = ref(properties());
    let answer!: (saved: EntityProperties) => void;
    const onSave = vi.fn<(changes: EntityChanges) => Promise<EntityProperties | null>>(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const form = useEntityForm({ properties: source, onSave });
    form.name.value = "Leselampe";
    const saving = form.save();
    source.value = properties({ entityId: "light.new" });
    await nextTick();
    answer(properties({ name: "Leselampe" }));
    await saving;

    expect(form.name.value).toBe("Leselampe");
    expect(form.isEdited.value).toBe(false);
  });

  it.each([
    ["keeps what was picked", { entityId: "light.new" }, "3"],
    ["drops it for another one with its entity ID", { registryId: "two" }, ""],
  ])("display: %s", async (_, now, precision) => {
    const source = ref(properties());
    const form = useEntityDisplayForm({
      properties: source,
      saveClass: noSave,
      saveDisplay: noSave,
    });
    form.precision.value = "3";
    source.value = properties(now);
    await nextTick();

    expect(form.precision.value).toBe(precision);
  });

  it("display: a unit that is only missing with the state is no change made in HA", async () => {
    const withUnit = (unit: string | null) =>
      properties({ display: { ...properties().display, unit } });
    const source = ref(withUnit("°C"));
    const form = useEntityDisplayForm({
      properties: source,
      saveClass: noSave,
      saveDisplay: noSave,
    });
    form.unit.value = "°F";
    const said: boolean[] = [];
    for (const unit of [null, "°C", "K"]) {
      source.value = withUnit(unit);
      await nextTick();
      said.push(form.isOvertakenInHa.value);
    }

    expect(form.unit.value).toBe("°F");
    expect(said).toEqual([false, false, true]);
  });

  it.each([
    ["keeps the picked folder", { entityId: "light.new" }, "Bad"],
    ["drops it for another one with its entity ID", { registryId: "two" }, ""],
  ])("place: %s", async (_, now, path) => {
    const wrapper = mount(EntityPlaceForm, {
      props: {
        properties: properties(),
        categoryPath: null,
        allPaths: ["Bad"],
        areas: AREAS,
        isBusy: false,
        saveChanges: noSave,
      },
      global,
    });
    const folder = wrapper.getComponent(PlaceFolderField);
    folder.vm.$emit("update:modelValue", "Bad");
    await wrapper.setProps({ properties: properties(now) });

    expect(folder.props("modelValue")).toBe(path);
  });
});
