// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, reactive, ref } from "vue";

import { i18n } from "@/i18n";
import type { EntityOption } from "@/types/editor";

import { useEntityPicker, type EntityPickerInput } from "../useEntityPicker";

function entity(entityId: string, deviceClass: string | null = null): EntityOption {
  return {
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "x",
    unit: null,
    deviceClass,
    options: null,
    deviceId: null,
    deviceName: null,
    areaId: null,
    areaName: null,
    labels: [],
    categoryPath: null,
    isInRegistry: true,
    labelIds: [],
    isHidden: false,
    isDisabled: false,
  };
}

const ENTITIES = [
  entity("sensor.temperatur", "temperature"),
  entity("sensor.alarm", "timestamp"),
  entity("input_datetime.wecker"),
  entity("light.a"),
  ...Array.from({ length: 8 }, (_, index) => entity(`zone.z${index}`)),
];

function setup(options: Partial<EntityPickerInput>, text = "") {
  const picker = reactive<EntityPickerInput>({
    entities: ENTITIES,
    selected: [],
    domains: [],
    usedIds: [],
    areaId: null,
    canPickArea: false,
    ...options,
  });
  const holder: { state?: ReturnType<typeof useEntityPicker> } = {};
  const Host = defineComponent({
    setup() {
      holder.state = useEntityPicker({ picker, query: ref(text) });
      return () => null;
    },
  });
  mount(Host, { global: { plugins: [i18n] } });
  if (!holder.state) throw new Error("no picker");

  return { state: holder.state, picker };
}

const ids = (entities: EntityOption[]) => entities.map(({ entityId }) => entityId);

describe("useEntityPicker", () => {
  it("offers only what HA takes here, of a domain only its device class", () => {
    const domains = ["input_datetime", "sensor"];
    const all = setup({ domains }, "e");
    const timestamps = setup({ domains, deviceClasses: { sensor: "timestamp" } }, "e");

    expect(ids(all.state.results.value)).toContain("sensor.temperatur");
    expect(ids(timestamps.state.results.value)).toEqual(["sensor.alarm", "input_datetime.wecker"]);
  });

  it("starts with everything that is chosen, then what the flow uses", () => {
    const selected = ["zone.z1", "zone.z2", "zone.z3", "zone.z4", "zone.z5", "zone.z6"];
    const { state, picker } = setup({
      domains: ["zone"],
      selected,
      usedIds: ["zone.z0", "zone.z1"],
    });

    expect(ids(state.suggested.value)).toEqual([...selected, "zone.z0"]);
    // Taking one away does not move the list under the pointer
    picker.selected = selected.slice(1);
    expect(ids(state.suggested.value)).toEqual([...selected, "zone.z0"]);
  });
});
