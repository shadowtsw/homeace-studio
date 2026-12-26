// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { createI18n } from "vue-i18n";

import { DRAG_KIND, useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type FillSession } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => ({
  ...(await original<object>()),
  fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  fetchDeviceWords: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}));

window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;

/**
 * The tiles of a finished entry made from a blueprint (0.17.1, Fund 47): a row dragged from the
 * normal list onto a tile does what it does while filling in, and waits for "In HA speichern".
 */
const ingredient = (key: string, name: string, field: string, options = {}): Ingredient =>
  ({
    key,
    name,
    description: "",
    selector: { kind: field === "thing" ? "entity" : field, options },
    field,
    role: "optional",
    section: null,
    default: null,
  }) as unknown as Ingredient;

const motion = ingredient("motion", "Melder", "thing", {
  filter: [{ domain: "binary_sensor", device_class: "motion" }],
});
const lights = ingredient("lights", "Lampen", "thing", { multiple: true });
const paused = ingredient("paused", "Pausiert", "thing", { filter: [{ domain: "automation" }] });
const level = ingredient("level", "Schwelle", "number", { min: 0, max: 100 });
const recipe = {
  domain: "automation",
  ingredients: [motion, lights, paused, level],
  sections: [],
  flow: {
    triggers: [{ trigger: "state", entity_id: { "!input": "motion" }, to: "on" }],
    conditions: [
      { condition: "numeric_state", entity_id: "sensor.x", above: { "!input": "level" } },
    ],
    actions: [
      { action: "light.turn_on", target: { entity_id: { "!input": "lights" } } },
      { action: "automation.turn_off", target: { entity_id: { "!input": "paused" } } },
    ],
  },
} as unknown as Recipe;

function entity(entityId: string, overrides: Partial<EntityOption> = {}): EntityOption {
  return {
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "off",
    unit: null,
    deviceClass: null,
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
    ...overrides,
  };
}

const hall = entity("binary_sensor.hall", { deviceClass: "motion" });
const door = entity("binary_sensor.door", { deviceClass: "door" });
const lampA = entity("light.a");
const lampB = entity("light.b");
const helper = entity("input_number.limit");
const scene = entity("scene.cosy");
/** The open entry itself, and another one of its kind. */
const self = entity("automation.door");
const other = entity("automation.window");
/** Group helpers without a class of their own: they count as what their members are (0.17.3). */
const fittingGroup = entity("binary_sensor.hall_group", {
  integration: "group",
  memberClasses: ["motion"],
});
const mixedGroup = entity("binary_sensor.mixed_group", {
  integration: "group",
  memberClasses: ["motion", "occupancy"],
});

const plain = usePlainEntityDrag();
const dragSession = useDragSession();

/** A row of the normal list: an entity, or an entry (a helper, scene, script, automation). */
function start(option: EntityOption, kind: "entity" | "entry"): void {
  plain.start(option);
  dragSession.begin({
    kind: kind === "entry" ? DRAG_KIND.entry : DRAG_KIND.entity,
    id: option.entityId,
    ids: [option.entityId],
    look: { icon: null, fallback: "mdi-help", tone: "", name: option.shortName },
    onEnd: plain.end,
  });
}

function setup(values: Record<string, unknown> = {}, entityId = "automation.door") {
  const plainOnes = [hall, door, lampA, lampB, helper, scene, self, other];
  useLookupsStore().entities = [...plainOnes, fittingGroup, mixedGroup];
  const fillSession = reactive<FillSession>({
    recipe,
    values,
    marked: null,
    // The page keeps the draft: the value changes, nothing is saved
    setValue: (key, value) => {
      if (value === undefined) delete fillSession.values[key];
      else fillSession.values = { ...fillSession.values, [key]: value };
    },
    mark: (key) => (fillSession.marked = key),
    isEntry: true,
    entityId,
  });
  useBlueprintFillStore().setEntrySession(fillSession as FillSession);
  const wrapper = mount(RecipeView, {
    props: {
      recipe,
      flowId: entityId,
      isTechnicalDetailsVisible: false,
      values,
      isFilling: true,
      marked: null,
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  const tile = (key: string): HTMLElement =>
    wrapper.get(`[data-tile="${key}"]`).element as HTMLElement;
  return {
    wrapper,
    fillSession,
    tile,
    over: (key: string) => dragSession.overElement(tile(key), 0, 0),
    drop: async (key: string): Promise<void> => {
      dragSession.overElement(tile(key), 0, 0);
      dragSession.release();
      await flushPromises();
    },
  };
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  dragSession.cancel();
  plain.end();
  document.body.innerHTML = "";
});

describe("a tile of a finished entry takes what is dragged, as while filling in (0.17.1, Fund 47)", () => {
  it("replaces the device of a single field", async () => {
    const { wrapper, fillSession, over, drop } = setup({ motion: "binary_sensor.door" });
    await flushPromises();
    start(hall, "entity");
    await wrapper.vm.$nextTick();

    expect(over("motion")?.isOk).toBe(true);
    await drop("motion");
    expect(fillSession.values.motion).toBe("binary_sensor.hall");
  });

  it("adds to a tile for several, and says in grey why a thing does not fit", async () => {
    const { wrapper, fillSession, over, drop, tile } = setup({ lights: ["light.a"] });
    await flushPromises();
    start(lampB, "entity");
    await wrapper.vm.$nextTick();

    await drop("lights");
    expect(fillSession.values.lights).toEqual(["light.a", "light.b"]);

    start(door, "entity");
    await wrapper.vm.$nextTick();
    expect(tile("motion").classList).toContain("is-drop-no");
    expect(over("motion")?.isOk).toBe(false);
    await drop("motion");
    expect(fillSession.values.motion).toBeUndefined();
  });

  describe("a group helper from the normal list, nothing marked (0.17.3, guard for Fund 105)", () => {
    it("whose members all fit: the tile lights up, says „… ersetzen“ and takes it", async () => {
      const { wrapper, fillSession, over, drop, tile } = setup({ motion: "binary_sensor.door" });
      await flushPromises();
      start(fittingGroup, "entry");
      await wrapper.vm.$nextTick();

      expect(tile("motion").classList).toContain("is-drop-ok");
      expect(over("motion")).toEqual({
        text: "Loslassen: in „Melder“ ersetzen",
        isOk: true,
        isSingle: true,
      });
      await drop("motion");
      expect(fillSession.values.motion).toBe("binary_sensor.hall_group");
    });

    it("with another member: never silent, grey „Passt nicht zu „…““, the value stays", async () => {
      const { wrapper, fillSession, over, drop, tile } = setup({ motion: "binary_sensor.door" });
      await flushPromises();
      start(mixedGroup, "entry");
      await wrapper.vm.$nextTick();

      expect(tile("motion").classList).toContain("is-drop-no");
      expect(over("motion")).toEqual({
        text: "Passt nicht zu „Melder“",
        isOk: false,
        isSingle: true,
      });
      await drop("motion");
      expect(fillSession.values.motion).toBe("binary_sensor.door");
    });
  });

  it("takes a helper from the normal list for a value, as an entry counts as its entity", async () => {
    const { wrapper, fillSession, over, drop } = setup({ level: 10 });
    await flushPromises();
    start(helper, "entry");
    await wrapper.vm.$nextTick();

    expect(over("level")?.isOk).toBe(true);
    await drop("level");
    expect(fillSession.values.level).toBe("input_number.limit");
  });

  it("refuses a scene on a number in grey, and nothing changes", async () => {
    const { wrapper, fillSession, over, drop } = setup({ level: 10 });
    await flushPromises();
    start(scene, "entry");
    await wrapper.vm.$nextTick();

    expect(over("level")?.isOk).toBe(false);
    await drop("level");
    expect(fillSession.values.level).toBe(10);
  });

  it.each(["entity", "entry"] as const)(
    "refuses the open automation itself on every tile, dragged as %s; another one goes in (0.17.2)",
    async (kind) => {
      const { wrapper, fillSession, over, drop, tile } = setup({ lights: ["light.a"], level: 10 });
      await flushPromises();
      for (const key of ["paused", "lights", "level"]) {
        start(self, kind);
        await wrapper.vm.$nextTick();
        expect(over(key)).toEqual({
          text: "Das ist diese Automation selbst.",
          isOk: false,
          isSingle: true,
        });
        await wrapper.vm.$nextTick();
        expect(tile(key).classList).toContain("is-drop-no");
        await drop(key);
      }
      expect(fillSession.values).toEqual({ lights: ["light.a"], level: 10 });

      start(other, kind);
      await wrapper.vm.$nextTick();
      await drop("paused");
      expect(fillSession.values.paused).toBe("automation.window");
    },
  );

  it("says it of a script in its words, and leaves a value that names the entry itself", async () => {
    const script = entity("script.evening");
    const { wrapper, fillSession, over, drop } = setup(
      { lights: ["script.evening"] },
      script.entityId,
    );
    useLookupsStore().entities = [script, lampA];
    await flushPromises();
    start(script, "entry");
    await wrapper.vm.$nextTick();
    expect(over("lights")?.text).toBe("Das ist dieses Skript selbst.");
    await drop("lights");
    expect(fillSession.values.lights).toEqual(["script.evening"]);

    start(lampA, "entity");
    await wrapper.vm.$nextTick();
    await drop("lights");
    expect(fillSession.values.lights).toEqual(["script.evening", "light.a"]);
  });
});
