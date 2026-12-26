// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import { createI18n } from "vue-i18n";

import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import { DRAG_KIND, useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import {
  useBlueprintFillStore,
  type BlueprintFill,
  type FillSession,
} from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import { areaFilter } from "@/utils/entries/entryFilter";
import { FLASH_CLASS } from "@/utils/flash";
import { scrollToPlace } from "@/utils/scrollToPlace";

import BlueprintFillList from "../../fill/BlueprintFillList.vue";
import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => ({
  ...(await original<object>()),
  fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  fetchDeviceWords: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
}));
// The jump of "Zur Stelle" (Fund 25), the one way the page may move on its own
vi.mock("@/utils/scrollToPlace", () => ({ scrollToPlace: vi.fn<() => void>() }));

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

/** A thing in "Das brauchst du": a tile that takes a value (Fund 2), not steps. */
const lamp = {
  key: "lamp",
  name: "Lampe",
  description: "",
  selector: { kind: "entity", options: { filter: [{ domain: "light" }] } },
  field: "thing",
  role: "required",
  section: null,
  default: null,
} as unknown as Ingredient;
const withLamp = { ...recipe, ingredients: [...recipe.ingredients, lamp] } as Recipe;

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
  marked = null,
  isLive = false,
}: {
  values?: Record<string, unknown>;
  flow?: Recipe;
  entityId?: string;
  marked?: string | null;
  /** The page takes the new value back, so the lanes show it. */
  isLive?: boolean;
} = {}) {
  useLookupsStore().entities = [script, scene, light, motion];
  const page: { wrapper?: VueWrapper; values: Record<string, unknown> } = { values };
  const fillSession = reactive<FillSession>({
    recipe: flow,
    values,
    marked,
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
      marked,
      // The page keeps the marked tile, and the list column follows it (A3 and A4)
      "onUpdate:marked": (key: string | null) => {
        useBlueprintFillStore().session?.mark(key);
        void page.wrapper?.setProps({ marked: key });
      },
      "onSet-value": (key: string, value: unknown) => {
        if (!isLive || !page.wrapper) return;
        page.values = { ...page.values, [key]: value };
        void page.wrapper.setProps({ values: page.values });
      },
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
    // A number takes only a helper (0.17.1, Fund 47: as while filling in), a script is not one
    expect(readyOf("lag")).toBe("no");
    // A place without a lane refuses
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
});

describe("letting go on the tile of a place leaves the page where it is (0.17.0, Fund 36)", () => {
  const scrolledIntoView = vi.fn<() => void>();
  // Many delays before the place: the flow starts folded (more than 40 steps)
  const long = recipeWith([
    ...Array.from({ length: 41 }, () => ({ delay: { seconds: 1 } })),
    { "!input": "after" },
  ]);

  beforeEach(() => {
    // jsdom lays nothing out, so it has no scrollIntoView
    Element.prototype.scrollIntoView = scrolledIntoView;
    scrolledIntoView.mockClear();
    vi.mocked(scrollToPlace).mockClear();
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  function expectNothingMoved(): void {
    expect(scrolledIntoView).not.toHaveBeenCalled();
    expect(scrollToPlace).not.toHaveBeenCalled();
    expect(window.scrollTo).not.toHaveBeenCalled();
  }

  /** The owner's case: the "Ablauf" folded by hand; or a long one, folded from the start. */
  async function foldedPage(flow: Recipe | null) {
    const page = setup({ values: { after: [notify] }, flow: flow ?? recipe, isLive: true });
    await flushPromises();
    if (!flow) await page.wrapper.get("[data-recipe-flow]").trigger("click");
    expect(page.wrapper.find("[data-slot-lane]").exists()).toBe(false);
    return page;
  }

  it.each([
    ["folded by hand", null],
    ["long, folded from the start", long],
  ])(
    "a flow %s stays folded: menu at the tile, step in the place, the tile flashes",
    async (_, flow) => {
      const { wrapper, drop, menuTexts, pick, newValue, tile } = await foldedPage(flow);
      start(script);
      await wrapper.vm.$nextTick();

      await drop("after");
      expect(wrapper.findComponent(ChipEditorPopover).props("anchor")).toBe(tile("after"));
      expect(menuTexts()).toEqual([
        expect.stringContaining("Ausführen"),
        expect.stringContaining("Starten, ohne zu warten"),
      ]);
      await pick("Ausführen");
      // At the end of the place's own steps, as before; the tile shows it
      expect(newValue("after")).toEqual([notify, { action: "script.evening" }]);
      expect(tile("after").classList).toContain(FLASH_CLASS);
      expect(wrapper.get("[data-recipe-flow]").attributes("aria-expanded")).toBe("false");
      expect(wrapper.find("[data-slot-lane]").exists()).toBe(false);
      expect(wrapper.emitted("update:marked")).toBeUndefined();
      expectNothingMoved();
    },
  );

  it("an open flow does not move either; the lane shows the new step without flashing it", async () => {
    const { wrapper, drop, newValue, tile } = setup({ isLive: true });
    await flushPromises();
    start(scene);
    await wrapper.vm.$nextTick();

    await drop("after");
    expect(newValue("after")).toEqual([expect.objectContaining({ action: "scene.turn_on" })]);
    await flushPromises();
    const step = wrapper.get('[data-slot-lane] [data-block-id="slot:after:actions.0"]');
    expect(step.classes()).not.toContain(FLASH_CLASS);
    expect(tile("after").classList).toContain(FLASH_CLASS);
    expectNothingMoved();
  });

  it("a drop into the lane itself still brings its new step into view and flashes it", async () => {
    const { wrapper, pick, newValue, tile } = setup({ isLive: true });
    await flushPromises();
    start(light);
    await wrapper.vm.$nextTick();

    session.overElement(wrapper.get('[data-slot-lane="after"] [data-drop-key]').element, 0, 0);
    session.release();
    await flushPromises();
    // Without the catalog (it never comes here) the choices keep the action's id
    await pick("light.turn_on");
    expect(newValue("after")).toEqual([
      expect.objectContaining({ action: "light.turn_on", target: { entity_id: "light.hall" } }),
    ]);
    const step = wrapper.get('[data-slot-lane] [data-block-id="slot:after:actions.0"]');
    expect(scrolledIntoView.mock.contexts).toEqual([step.element]);
    expect(step.classes()).toContain(FLASH_CLASS);
    expect(tile("after").classList).not.toContain(FLASH_CLASS);
  });

  it("a tile of „Das brauchst du“ (A3, Fund 2): the value goes in and flashes, nothing moves", async () => {
    const fillStore = useBlueprintFillStore();
    fillStore.fill = {
      target: { domain: "automation", path: "demo/light.yaml" },
      recipe: withLamp,
      values: {},
      suggested: [],
      marked: null,
    } as unknown as BlueprintFill;
    const { wrapper, drop, tile } = setup({ flow: withLamp });
    await flushPromises();
    start(light);
    await wrapper.vm.$nextTick();

    await drop("lamp");
    expect(fillStore.fill?.values.lamp).toBe("light.hall");
    expect(tile("lamp").classList).toContain(FLASH_CLASS);
    expectNothingMoved();
  });

  it("“Zur Stelle” on the tile afterwards goes to the place, which holds the new step", async () => {
    const { wrapper, drop, pick } = await foldedPage(null);
    start(script);
    await wrapper.vm.$nextTick();
    await drop("after");
    await pick("Ausführen");

    await wrapper.get('[data-tile="after"] [data-tile-jump]').trigger("click");
    await flushPromises();
    const place = wrapper.get('[data-block-id="actions.3"]');
    expect(vi.mocked(scrollToPlace).mock.calls.map(([element]) => element)).toEqual([
      place.element,
    ]);
    expect(place.findAll("[data-slot-lane] [data-block-id]")).toHaveLength(2);
  });

  describe("a click on a row of the place's list (0.17.0, Fund 37)", () => {
    /** The place marked, its list beside the page; the flow folded by hand, or open. */
    async function withPlaceList(isFolded: boolean) {
      const page = setup({ values: { after: [notify] }, marked: "after", isLive: true });
      const list = mount(BlueprintFillList, {
        global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
      });
      await flushPromises();
      if (isFolded) await page.wrapper.get("[data-recipe-flow]").trigger("click");
      const row = list.get('[data-fill-candidate="script.evening"]');
      return { ...page, list, row };
    }

    it("goes to the tile while the flow is folded, as letting go there does", async () => {
      const { wrapper, list, row, menuTexts, pick, newValue, tile } = await withPlaceList(true);
      expect(wrapper.find("[data-slot-lane]").exists()).toBe(false);

      // Before, nothing happened at all: the folded flow has no lane to take it
      await row.trigger("click");
      await flushPromises();
      expect(wrapper.findComponent(ChipEditorPopover).props("anchor")).toBe(tile("after"));
      expect(menuTexts()).toEqual([
        expect.stringContaining("Ausführen"),
        expect.stringContaining("Starten, ohne zu warten"),
      ]);
      await pick("Ausführen");
      expect(newValue("after")).toEqual([notify, { action: "script.evening" }]);
      expect(tile("after").classList).toContain(FLASH_CLASS);
      expect(wrapper.get("[data-recipe-flow]").attributes("aria-expanded")).toBe("false");
      expect(list.emitted("openDetail")).toHaveLength(1);
      expectNothingMoved();
      list.unmount();
    });

    it("goes to the lane while the flow shows it: the new step comes into view and flashes", async () => {
      const { wrapper, list, row, pick, newValue, tile } = await withPlaceList(false);

      await row.trigger("click");
      await flushPromises();
      await pick("Ausführen");
      expect(newValue("after")).toEqual([notify, { action: "script.evening" }]);
      await flushPromises();
      const step = wrapper.get('[data-slot-lane] [data-block-id="slot:after:actions.1"]');
      expect(scrolledIntoView.mock.contexts).toEqual([step.element]);
      expect(step.classes()).toContain(FLASH_CLASS);
      expect(tile("after").classList).not.toContain(FLASH_CLASS);
      list.unmount();
    });
  });
});

describe("letting go on a tile leaves the marking and the list as they were (0.17.0, Fund 28)", () => {
  /** The list column beside the page, on another place than the one the drop goes to. */
  async function withList(): Promise<VueWrapper> {
    useStudioStore().category = areaFilter("attic");
    const list = mount(BlueprintFillList, {
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    await list.get("input[type=search]").setValue("Flur");
    return list;
  }

  function expectListAsBefore(list: VueWrapper): void {
    expect(list.get("[data-fill-unmark]").text()).toBe("Passt zu: Nur wenn");
    expect((list.get("input[type=search]").element as HTMLInputElement).value).toBe("Flur");
    expect(useStudioStore().category).toBe(areaFilter("attic"));
  }

  it("the tile of a place: the step goes in, the list stays on the place marked before (A4)", async () => {
    const { wrapper, fillSession, drop, newValue, tile } = setup({ marked: "only_if" });
    const list = await withList();
    await flushPromises();
    start(scene);
    await wrapper.vm.$nextTick();

    await drop("after");
    expect(newValue("after")).toEqual([expect.objectContaining({ action: "scene.turn_on" })]);
    expect(wrapper.emitted("update:marked")).toBeUndefined();
    expect(wrapper.props("marked")).toBe("only_if");
    expect(fillSession.marked).toBe("only_if");
    expect(tile("after").classList).not.toContain("recipe-tile--marked");
    expectListAsBefore(list);
    list.unmount();
  });

  it("any other tile: the value goes in, the list stays on the place marked before (A3)", async () => {
    const fillStore = useBlueprintFillStore();
    fillStore.fill = {
      target: { domain: "automation", path: "demo/light.yaml" },
      recipe: withLamp,
      values: {},
      suggested: [],
      marked: "only_if",
    } as unknown as BlueprintFill;
    const { wrapper, drop, over } = setup({ flow: withLamp, marked: "only_if" });
    const list = await withList();
    await flushPromises();
    start(light);
    await wrapper.vm.$nextTick();

    expect(over("lamp")?.isOk).toBe(true);
    await drop("lamp");
    expect(fillStore.fill?.values.lamp).toBe("light.hall");
    expect(fillStore.fill?.marked).toBe("only_if");
    expect(wrapper.emitted("update:marked")).toBeUndefined();
    expectListAsBefore(list);
    list.unmount();
  });

  it("only the click marks a tile, and its list shows", async () => {
    const { wrapper, fillSession } = setup({ marked: "only_if" });
    const list = await withList();
    await flushPromises();

    await wrapper.get('[data-tile="after"]').trigger("click");
    await flushPromises();
    expect(wrapper.props("marked")).toBe("after");
    expect(fillSession.marked).toBe("after");
    expect(list.get("[data-fill-unmark]").text()).toBe("Passt zu: Danach");
    list.unmount();
  });
});
