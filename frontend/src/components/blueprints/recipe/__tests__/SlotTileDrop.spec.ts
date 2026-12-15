// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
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

function slot(key: string, name: string, kind: string): Ingredient {
  return {
    key,
    name,
    description: "",
    selector: { kind, options: {} },
    field: "slot",
    role: "optional",
    section: null,
    default: [],
  } as unknown as Ingredient;
}

const after = slot("after", "Danach", "action");
const onlyIf = slot("only_if", "Nur wenn", "condition");
const when = slot("when", "Wenn das passiert", "trigger");
/** A place that stands nowhere in the flow: its tile has no place to hand anything to. */
const nowhere = slot("nowhere", "Nirgends", "action");
/**
 * A place the flow uses only in a formula, through a variable (`variables: { extra: !input spare }`
 * becomes its bridge): it has a place for "Zur Stelle", but no lane.
 */
const spare = { ...slot("spare", "Reserve", "action"), bridges: [{ variable: "extra" }] };
const lag = {
  key: "lag",
  name: "Nachlauf",
  description: "",
  selector: { kind: "number", options: { min: 0, max: 60 } },
  field: "number",
  role: "optional",
  section: null,
  default: 5,
} as unknown as Ingredient;

function recipeWith(actions: unknown[]): Recipe {
  return {
    domain: "automation",
    ingredients: [after, onlyIf, when, nowhere, spare, lag],
    sections: [],
    flow: {
      triggers: [{ "!input": "when" }],
      conditions: [{ "!input": "only_if" }],
      actions,
    },
  } as unknown as Recipe;
}

const notify = { action: "notify.notify", data: { message: "Hallo" } };
const recipe = recipeWith([
  { delay: { minutes: { "!input": "lag" } } },
  { condition: "template", value_template: "{{ extra | count > 0 }}" },
  notify,
  { "!input": "after" },
]);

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

const script = entity("script.evening", { shortName: "Abendstimmung" });
const scene = entity("scene.cosy", { shortName: "Gemütlich" });
const light = entity("light.hall", { shortName: "Flurlicht" });
const motion = entity("binary_sensor.hall", { shortName: "Flur", deviceClass: "motion" });

const drag = usePlainEntityDrag();
const session = useDragSession();

/** Grabs the entity in the list, as its row does. */
function start(option: EntityOption): void {
  drag.start(option);
  session.begin({
    kind: DRAG_KIND.entity,
    id: option.entityId,
    ids: [option.entityId],
    look: { icon: null, fallback: "mdi-help", tone: "", name: option.shortName },
    onEnd: drag.end,
  });
}

/**
 * The values of a finished entry (A4) or a filling (A3): the page hands its session to the store
 * and keeps the marked tile.
 */
function setup({
  values = {},
  flow = recipe,
  entityId,
}: { values?: Record<string, unknown>; flow?: Recipe; entityId?: string } = {}) {
  useLookupsStore().entities = [script, scene, light, motion];
  const page: { wrapper?: VueWrapper } = {};
  const fillSession = reactive<FillSession>({
    recipe: flow,
    values,
    marked: null,
    setValue: () => undefined,
    mark: (key) => (fillSession.marked = key),
    isEntry: entityId !== undefined,
    ...(entityId ? { entityId } : {}),
  });
  useBlueprintFillStore().setEntrySession(fillSession as FillSession);
  const wrapper = mount(RecipeView, {
    props: {
      recipe: flow,
      flowId: "automation.door",
      isTechnicalDetailsVisible: false,
      values,
      isFilling: true,
      marked: null,
      "onUpdate:marked": (key: string | null) => page.wrapper?.setProps({ marked: key }),
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  page.wrapper = wrapper;
  const tile = (key: string): HTMLElement =>
    wrapper.get(`[data-tile="${key}"]`).element as HTMLElement;
  return {
    wrapper,
    fillSession,
    tile,
    /** What the tile says from the start of the drag: ok, no or none. */
    readyOf: (key: string) => tile(key).dataset.drop,
    /** The chip's words over the tile, and whether it fits. */
    over: (key: string) => session.overElement(tile(key), 0, 0),
    drop: async (key: string): Promise<void> => {
      session.overElement(tile(key), 0, 0);
      session.release();
      await flushPromises();
    },
    menuTexts: (): string[] =>
      [...document.body.querySelectorAll<HTMLElement>(".choice-list__item")].map(
        (item) => item.textContent?.trim() ?? "",
      ),
    pick: async (text: string): Promise<void> => {
      [...document.body.querySelectorAll<HTMLElement>(".choice-list__item")]
        .find((item) => item.textContent?.includes(text))
        ?.click();
      await flushPromises();
    },
    newValue: (key: string): unknown =>
      (wrapper.emitted("set-value") ?? []).find(([emitted]) => emitted === key)?.[1],
  };
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  session.cancel();
  drag.end();
  document.body.innerHTML = "";
});

describe("the tile of a place hands a drop to its place (0.17.0, Fund 26)", () => {
  it("lights up like its place, and a tile without a place takes nothing", async () => {
    const { wrapper, readyOf } = setup();
    await flushPromises();
    start(script);
    await wrapper.vm.$nextTick();

    expect(readyOf("after")).toBe("ok");
    expect(wrapper.get("[data-block-id] [data-slot-lane]").attributes("data-drop")).toBe("ok");
    // A number takes no row by dragging in a finished entry; a place without a lane refuses
    expect(readyOf("lag")).toBe("none");
    expect(readyOf("nowhere")).toBe("no");
    expect(readyOf("spare")).toBe("no");
    // It has a place for "Zur Stelle" (the formula), but no lane
    expect(wrapper.get('[data-tile="spare"]').classes()).toContain("recipe-tile--has-place");
    expect(wrapper.get('[data-tile="after"]').classes()).toContain("is-drop-ok");
  });

  it("says what happens and that the user picks, then shows the place's menu at the tile", async () => {
    const { wrapper, over, drop, menuTexts, pick, newValue, tile } = setup({
      values: { after: [notify] },
    });
    await flushPromises();
    start(script);
    await wrapper.vm.$nextTick();

    expect(over("after")).toEqual({
      text: "Loslassen: neue Aktion in „Danach“ · als letzter Schritt, du wählst gleich",
      isOk: true,
      isSingle: true,
    });
    await wrapper.vm.$nextTick();
    expect(tile("after").classList).toContain("is-drop-over");

    await drop("after");
    expect(menuTexts()).toEqual([
      expect.stringContaining("Ausführen"),
      expect.stringContaining("Starten, ohne zu warten"),
    ]);
    await pick("Ausführen");
    // At the end of the place's own steps, as a click on the row of its list does (Fund 21)
    expect(newValue("after")).toEqual([notify, { action: "script.evening" }]);
  });

  it("puts a scene in at once, as the place does", async () => {
    const { wrapper, over, drop, menuTexts, newValue } = setup();
    await flushPromises();
    start(scene);
    await wrapper.vm.$nextTick();

    expect(over("after")?.text).toMatch(/^Loslassen: .+ in „Danach“ · als letzter Schritt$/);
    await drop("after");
    expect(menuTexts()).toEqual([]);
    expect(newValue("after")).toEqual([
      expect.objectContaining({ action: "scene.turn_on", target: { entity_id: "scene.cosy" } }),
    ]);
  });

  it("offers the choices of a trigger place and of a condition place", async () => {
    const { wrapper, over, drop, menuTexts, pick, newValue } = setup();
    await flushPromises();
    start(light);
    await wrapper.vm.$nextTick();

    expect(over("when")?.text).toBe(
      "Loslassen: neuer Auslöser in „Wenn das passiert“ · als weiterer Auslöser, du wählst gleich",
    );
    await drop("when");
    expect(menuTexts()).toEqual(
      expect.arrayContaining(["Wird eingeschaltet", "Wird ausgeschaltet"]),
    );
    await pick("Wird eingeschaltet");
    expect(newValue("when")).toEqual([{ trigger: "state", entity_id: "light.hall", to: "on" }]);

    start(motion);
    await wrapper.vm.$nextTick();
    expect(over("only_if")?.text).toBe(
      "Loslassen: neue Bedingung in „Nur wenn“ · als weitere Bedingung, du wählst gleich",
    );
  });

  it("refuses in grey with the place's own reason, and letting go does nothing", async () => {
    const { wrapper, readyOf, over, drop, menuTexts } = setup();
    await flushPromises();
    start(motion);
    await wrapper.vm.$nextTick();

    expect(readyOf("after")).toBe("no");
    expect(wrapper.get('[data-tile="after"]').classes()).toContain("is-drop-no");
    expect(over("after")).toEqual({
      text: de.flow.drop.why.sensor,
      isOk: false,
      isSingle: true,
    });
    await drop("after");
    expect(menuTexts()).toEqual([]);
    expect(wrapper.emitted("set-value")).toBeUndefined();

    start(scene);
    await wrapper.vm.$nextTick();
    expect(over("only_if")?.text).toBe(de.flow.drop.why.noCondition);
  });

  // Questions 1 and 2: the words of its list (`hasLaneIn`), and letting go does nothing
  it.each([
    ["nowhere", "„Nirgends“ wird im Ablauf nicht benutzt."],
    ["spare", "„Reserve“ wird im Ablauf nicht benutzt."],
  ])("refuses on the tile of %s, a place without a lane", async (key, text) => {
    const { wrapper, over, drop, menuTexts, tile } = setup();
    await flushPromises();
    start(scene);
    await wrapper.vm.$nextTick();

    expect(over(key)).toEqual({ text, isOk: false, isSingle: true });
    await wrapper.vm.$nextTick();
    expect(tile(key).classList).toContain("is-drop-no");
    await drop(key);
    expect(menuTexts()).toEqual([]);
    expect(wrapper.emitted("set-value")).toBeUndefined();
  });

  it("refuses the open entry in its own place with the words of its list (A4)", async () => {
    useLookupsStore().entities = [script];
    const { wrapper, over } = setup({ entityId: "script.evening" });
    await flushPromises();
    start(script);
    await wrapper.vm.$nextTick();

    expect(over("after")?.text).toBe(de.blueprints.fill.list.selfWhy.script);
  });

  it("goes into every place of the ingredient: they share one value, as in HA", async () => {
    const ifThen = {
      if: [{ condition: "state", entity_id: "sun.sun", state: "x" }],
      // oxlint-disable-next-line unicorn/no-thenable
      then: [{ "!input": "after" }],
      else: [{ "!input": "after" }],
    };
    const twice = recipeWith([ifThen]);
    const { wrapper, over, drop, newValue } = setup({ flow: twice });
    await flushPromises();
    expect(wrapper.findAll("[data-input='after'] [data-slot-lane]")).toHaveLength(2);
    start(scene);
    await wrapper.vm.$nextTick();

    expect(over("after")?.text).toMatch(/in „Danach“ · als letzter Schritt$/);
    await drop("after");
    expect(newValue("after")).toEqual([expect.objectContaining({ action: "scene.turn_on" })]);
  });

  it("opens a folded flow for the view first, then hands the drop to the place", async () => {
    const many = Array.from({ length: 41 }, () => ({ delay: { seconds: 1 } }));
    const { wrapper, over, drop, menuTexts } = setup({
      flow: recipeWith([...many, { "!input": "after" }]),
    });
    await flushPromises();
    expect(wrapper.find("[data-slot-lane]").exists()).toBe(false);
    start(script);
    await wrapper.vm.$nextTick();

    expect(over("after")?.isOk).toBe(true);
    await drop("after");
    // Marked like any tile a row was dropped on: the place shows, and asks at the tile
    expect(wrapper.props("marked")).toBe("after");
    expect(wrapper.find("[data-slot-lane]").exists()).toBe(true);
    expect(menuTexts()).toEqual([
      expect.stringContaining("Ausführen"),
      expect.stringContaining("Starten, ohne zu warten"),
    ]);
  });
});
