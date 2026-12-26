// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, reactive } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { DeviceWords } from "@/types/editor";
import { placeMenu } from "@/composables/blueprints/placeMenu";
import { scrollToPlace } from "@/utils/scrollToPlace";

import IngredientWindow from "../IngredientWindow.vue";
import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(() => Promise.resolve({})),
  };
});
// jsdom lays nothing out: the test sees how the page is asked to move, not where it ends up
vi.mock("@/utils/scrollToPlace", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    scrollToPlace: vi.fn<() => void>(),
  };
});

const thing = (key: string, role: "required" | "optional") =>
  ({
    key,
    name: `Name ${key}`,
    description: "",
    selector: { kind: "entity", options: {} },
    field: "thing",
    role,
    ...(role === "optional" ? { default: null } : {}),
    section: null,
  }) as unknown as Ingredient;

/**
 * An own blueprint like the owner's (Fund 35): a required button, seven devices one may plug in
 * (more than six: "Kannst du anschließen" starts folded) and a waiting time in the settings.
 */
function ownDraft(): OwnDraft {
  const plugged = Array.from({ length: 7 }, (_, index) => thing(`lampe_${index + 1}`, "optional"));
  const recipe = {
    domain: "automation",
    ingredients: [
      thing("taster", "required"),
      ...plugged,
      {
        key: "dauer",
        name: "Dauer",
        description: "",
        selector: { kind: "duration", options: {} },
        field: "duration",
        role: "optional",
        default: { seconds: 5 },
        section: null,
      },
    ],
    sections: [],
    flow: {
      triggers: [{ trigger: "state", entity_id: { "!input": "taster" } }],
      conditions: [],
      actions: [{ delay: { "!input": "dauer" } }],
    },
  } as unknown as Recipe;
  return reactive({
    target: null,
    base: recipe,
    recipe,
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    baseHash: null,
  }) as unknown as OwnDraft;
}

function mountPage(draft: OwnDraft) {
  const Page = defineComponent({
    setup() {
      return () =>
        h(RecipeView, {
          recipe: draft.recipe,
          draft,
          flowId: "blueprint:automation:homeace/somrig.yaml",
          isTechnicalDetailsVisible: false,
        });
    },
  });
  return mount(Page, {
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

const plugFold = () =>
  document.querySelector<HTMLElement>('[data-recipe-zone="optional"] .recipe-card__fold');
const fixedFold = () => document.querySelector<HTMLElement>("[data-recipe-fixed]");
const windowAnchor = (wrapper: ReturnType<typeof mountPage>) =>
  wrapper.findComponent(IngredientWindow).props("anchor");

async function pickMode(label: string): Promise<void> {
  const option = [
    ...document.querySelectorAll<HTMLElement>("[data-window-mode] [role=radio]"),
  ].find((item) => item.textContent?.trim() === label);
  option?.click();
  await flushPromises();
}

describe("the window of a tile follows it into another group (0.17.0, Fund 35)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("Pflicht → Optional: the folded group opens and the window hangs at the tile there", async () => {
    const wrapper = mountPage(ownDraft());
    await flushPromises();
    expect(plugFold()?.getAttribute("aria-expanded")).toBe("false");

    document.querySelector<HTMLElement>('[data-tile="taster"]')?.click();
    await flushPromises();
    await pickMode("Optional");

    const moved = document.querySelector('[data-reorder-group="plug"] > [data-tile="taster"]');
    expect(plugFold()?.getAttribute("aria-expanded")).toBe("true");
    expect(moved).not.toBeNull();
    expect(windowAnchor(wrapper)).toBe(moved);
    expect(windowAnchor(wrapper).isConnected).toBe(true);
  });

  it("Optional → Fest: the window goes with it to its tile under „Fest eingestellt“, opened", async () => {
    const wrapper = mountPage(ownDraft());
    await flushPromises();
    document.querySelector<HTMLElement>("[data-recipe-fixed]")?.click();
    await flushPromises();
    expect(document.querySelector("[data-recipe-fixed]")?.getAttribute("aria-expanded")).toBe(
      "false",
    );

    document.querySelector<HTMLElement>('[data-tile="dauer"]')?.click();
    await flushPromises();
    await pickMode("Fest");

    const fixedTile = document.querySelector('[data-fixed-tile="actions.0.delay"]');
    expect(document.querySelector("[data-recipe-fixed]")?.getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(fixedTile).not.toBeNull();
    expect(windowAnchor(wrapper)).toBe(fixedTile);
  });

  it("Fest → Pflicht: the window follows it back into „Das brauchst du“", async () => {
    const wrapper = mountPage(ownDraft());
    await flushPromises();
    document.querySelector<HTMLElement>('[data-tile="dauer"]')?.click();
    await flushPromises();
    await pickMode("Fest");
    await pickMode("Pflicht");

    const need = document.querySelector('[data-reorder-group="need"] > [data-tile="dauer"]');
    expect(need).not.toBeNull();
    expect(windowAnchor(wrapper)).toBe(need);
  });

  it("another tile changed by its context menu leaves the open window at its own tile", async () => {
    const wrapper = mountPage(ownDraft());
    await flushPromises();
    const own = document.querySelector('[data-tile="dauer"]');
    (own as HTMLElement | null)?.click();
    await flushPromises();

    placeMenu.value?.("in:taster")?.onPick("optional");
    await flushPromises();

    expect(wrapper.findComponent(IngredientWindow).props("ingredient")?.key).toBe("dauer");
    expect(windowAnchor(wrapper)).toBe(own);
    // The other tile still shows where it went (owner: "ja")
    expect(plugFold()?.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("a tile changed without its window shows where it went (0.17.0, Fund 35, owner: ja)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(scrollToPlace).mockClear();
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("Pflicht → Optional by its menu: the folded group opens, the page moves only if needed", async () => {
    const wrapper = mountPage(ownDraft());
    await flushPromises();
    expect(plugFold()?.getAttribute("aria-expanded")).toBe("false");

    placeMenu.value?.("in:taster")?.onPick("optional");
    await flushPromises();

    const moved = document.querySelector('[data-reorder-group="plug"] > [data-tile="taster"]');
    expect(plugFold()?.getAttribute("aria-expanded")).toBe("true");
    expect(moved).not.toBeNull();
    expect(wrapper.findComponent(IngredientWindow).exists()).toBe(false);
    expect(scrollToPlace).toHaveBeenCalledWith(moved, {
      behavior: "instant",
      isOnlyWhenHidden: true,
    });
  });

  it("Optional → Fest by its menu: „Fest eingestellt“ opens, its tile is shown", async () => {
    const wrapper = mountPage(ownDraft());
    await flushPromises();
    fixedFold()?.click();
    await flushPromises();
    expect(fixedFold()?.getAttribute("aria-expanded")).toBe("false");

    placeMenu.value?.("in:dauer")?.onPick("fixed");
    await flushPromises();

    const fixedTile = document.querySelector('[data-fixed-tile="actions.0.delay"]');
    expect(fixedFold()?.getAttribute("aria-expanded")).toBe("true");
    expect(fixedTile).not.toBeNull();
    expect(wrapper.findComponent(IngredientWindow).exists()).toBe(false);
    expect(scrollToPlace).toHaveBeenCalledWith(fixedTile, {
      behavior: "instant",
      isOnlyWhenHidden: true,
    });
  });
});
