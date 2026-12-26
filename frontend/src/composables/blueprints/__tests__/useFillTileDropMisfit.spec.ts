// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import { DRAG_KIND, type Drag } from "@/composables/dragDrop/useDragSession";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import { useFillTileDrop } from "../useFillTileDrop";

const sensor = (key: string, name: string): Ingredient =>
  ({
    key,
    name,
    description: "",
    selector: {
      kind: "entity",
      options: { filter: { domain: "binary_sensor", device_class: "motion" } },
    },
    field: "thing",
    role: "required",
    section: null,
    default: null,
  }) as unknown as Ingredient;

const entity = (entityId: string, deviceClass: string | null): EntityOption =>
  ({
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "off",
    deviceClass,
    deviceId: null,
    labels: [],
    isInRegistry: true,
    labelIds: [],
  }) as unknown as EntityOption;

/** A group made in HA's interface has no device class: it does not fit "Bewegungsmelder". */
const group = entity("binary_sensor.motion_group", null);
const hall = entity("binary_sensor.hall", "motion");
/** The finding of 0.17.3-test1: another kind, which no tile takes (owner 25.12.). */
const cpu = entity("sensor.cpu", "temperature");

const dragOf = (option: EntityOption): Drag =>
  ({
    kind: DRAG_KIND.entity,
    id: option.entityId,
    ids: [option.entityId],
    look: { icon: null, fallback: "mdi-help", tone: "", name: option.name },
  }) as unknown as Drag;

function setup(marked: string) {
  useLookupsStore().entities = [group, hall, cpu];
  const store = useBlueprintFillStore();
  store.fill = {
    target: { domain: "automation", path: "demo/x.yaml" },
    recipe: {
      domain: "automation",
      ingredients: [sensor("front", "Eingang"), sensor("back", "Hinten")],
      sections: [],
      flow: { triggers: [], conditions: [], actions: [] },
    } as unknown as Recipe,
    values: {},
    suggested: [],
    marked,
  } as unknown as BlueprintFill;
  const wrapper = mount(
    defineComponent({
      setup: () => useFillTileDrop({ places: ref([]) }),
      template: "<div />",
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return { zone: wrapper.vm.zoneOf, store };
}

describe("useFillTileDrop: what does not really fit (0.17-Fund 44)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("the marked tile takes a row that does not fit the filter, and says „trotzdem“", () => {
    const { zone } = setup("front");
    const status = zone("front").over?.(dragOf(group), { x: 0, y: 0 } as never);
    expect(status).toMatchObject({
      text: "Loslassen: trotzdem in „Eingang“ einsetzen",
      isOk: true,
    });
    expect(zone("front").ready?.(dragOf(group))).toBe("ok");
  });

  it("every other tile still refuses it", () => {
    const { zone } = setup("front");
    const status = zone("back").over?.(dragOf(group), { x: 0, y: 0 } as never);
    expect(status).toMatchObject({ text: "Passt nicht zu „Hinten“", isOk: false });
  });

  it("another kind: refused on the marked tile too, saying what is asked for (0.18)", () => {
    const { zone, store } = setup("front");
    expect(zone("front").over?.(dragOf(cpu), { x: 0, y: 0 } as never)).toMatchObject({
      text: "Passt nicht zu „Eingang“: gesucht ist ein Bewegungsmelder",
      isOk: false,
    });
    expect(zone("front").ready?.(dragOf(cpu))).toBe("no");
    zone("front").drop?.(dragOf(cpu), { x: 0, y: 0 } as never);
    expect(store.fill?.values.front).toBeUndefined();
  });

  it("a row that fits is dropped without „trotzdem“", () => {
    const { zone } = setup("front");
    expect(zone("front").over?.(dragOf(hall), { x: 0, y: 0 } as never)?.text).toBe(
      "Loslassen: in „Eingang“ einsetzen",
    );
  });

  it("letting go on the marked tile puts the same value in as a click does", () => {
    const { zone, store } = setup("front");
    zone("front").drop?.(dragOf(group), { x: 0, y: 0 } as never);
    expect(store.fill?.values.front).toBe("binary_sensor.motion_group");
    zone("back").drop?.(dragOf(group), { x: 0, y: 0 } as never);
    expect(store.fill?.values.back).toBeUndefined();
  });
});
