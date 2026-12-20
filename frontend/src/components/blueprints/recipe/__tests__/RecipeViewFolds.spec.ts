// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, reactive, ref } from "vue";
import { createI18n } from "vue-i18n";

import { emptyRecipe, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { DeviceWords } from "@/types/editor";
import type { ShareTarget } from "@/utils/blueprints/shareBits";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => ({
  ...(await original<object>()),
  fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(() => Promise.resolve({})),
}));
vi.mock("@/utils/scrollToPlace", async (original) => ({
  ...(await original<object>()),
  scrollToPlace: vi.fn<() => void>(),
}));

const duration = (key: string): Ingredient =>
  ({
    key,
    name: `Name ${key}`,
    description: "",
    selector: { kind: "duration", options: {} },
    field: "duration",
    role: "optional",
    default: { seconds: 5 },
    section: null,
  }) as unknown as Ingredient;

const when = (...steps: unknown[]): Record<string, unknown> =>
  Object.fromEntries([
    ["if", [{ condition: "state", entity_id: "light.flur", state: "on" }]],
    ["then", steps],
  ]);

/** A wait on its own, then two blocks with branches; "dauer" stands in both of them. */
function ownDraft(): OwnDraft {
  const recipe: Recipe = {
    ...emptyRecipe("automation"),
    name: "Flur",
    ingredients: [duration("dauer")],
    flow: {
      triggers: [],
      conditions: [],
      actions: [
        { delay: { seconds: 1 } },
        when({ delay: { "!input": "dauer" } }, { delay: { seconds: 7 } }),
        when({ delay: { "!input": "dauer" } }),
      ],
    },
  };
  return reactive({
    target: { domain: "automation", path: "homeace/flur.yaml" },
    base: recipe,
    recipe,
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    baseHash: null,
  }) as unknown as OwnDraft;
}

function mountPage() {
  const draft = ownDraft();
  const page = ref<{ goTo: (target: ShareTarget) => void } | null>(null);
  const Page = defineComponent({
    setup: () => () =>
      h(RecipeView, {
        ref: page,
        recipe: draft.recipe,
        draft,
        flowId: "blueprint:automation:homeace/flur.yaml",
        isTechnicalDetailsVisible: false,
      }),
  });
  mount(Page, {
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return page;
}

async function click(selector: string): Promise<void> {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`nothing to click: ${selector}`);
  element.click();
  await flushPromises();
}

const block = (id: string): string => `[data-block-id="${id}"]`;
const fold = (id: string): Promise<void> => click(`${block(id)} [data-fold-toggle]`);
const isFolded = (id: string): boolean =>
  document.querySelector(`${block(id)} [data-fold-toggle]`)?.getAttribute("aria-expanded") ===
  "false";

describe("RecipeView: only a jump opens a folded block (0.17.1, review finding 4)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("stays folded when a step above goes and the block only gets another address", async () => {
    mountPage();
    await flushPromises();
    await click('[data-tile="dauer"] [data-tile-jump]');
    await fold("actions.1");
    expect(isFolded("actions.1")).toBe(true);

    await click(`${block("actions.0")} [data-block-button="remove"]`);

    expect(isFolded("actions.0")).toBe(true);
    expect(isFolded("actions.1")).toBe(false);
  });

  it("stays folded when a value inside is made fixed: that is no jump", async () => {
    mountPage();
    await flushPromises();
    await fold("actions.1");
    await click('[data-tile="dauer"]');
    await click('[data-window-mode] [role="radio"]');

    expect(document.querySelectorAll("[data-fixed-tile]")).not.toHaveLength(0);
    expect(isFolded("actions.1")).toBe(true);
  });

  it("„Zur Stelle“ opens what hides the first place, every time", async () => {
    mountPage();
    await flushPromises();
    await fold("actions.1");
    await fold("actions.2");

    await click('[data-tile="dauer"] [data-tile-jump]');
    expect([isFolded("actions.1"), isFolded("actions.2")]).toEqual([false, true]);

    await fold("actions.1");
    await click('[data-tile="dauer"] [data-tile-jump]');
    expect(isFolded("actions.1")).toBe(false);
  });

  it("▲ ▼ in a tile's window open the place they go to", async () => {
    mountPage();
    await flushPromises();
    await fold("actions.1");
    await fold("actions.2");
    await click('[data-tile="dauer"]');
    expect([isFolded("actions.1"), isFolded("actions.2")]).toEqual([true, true]);

    await click(`[data-ingredient-window] [aria-label="${de.blueprints.window.next}"]`);
    expect([isFolded("actions.1"), isFolded("actions.2")]).toEqual([false, true]);
    await click(`[data-ingredient-window] [aria-label="${de.blueprints.window.next}"]`);
    expect([isFolded("actions.1"), isFolded("actions.2")]).toEqual([false, false]);
  });

  it("a fixed value's tile opens its step", async () => {
    mountPage();
    await flushPromises();
    await fold("actions.1");
    await click('[data-fixed-tile="actions.1.then.1.delay"]');
    expect(isFolded("actions.1")).toBe(false);
  });

  it("the page „Teilen“ opens the ingredient, the fixed value and the step it points at", async () => {
    const page = mountPage();
    await flushPromises();
    const targets: ShareTarget[] = [
      { kind: "ingredient", key: "dauer" },
      { kind: "fixed", path: "actions.1.then.1.delay" },
      { kind: "step", blockId: "actions.1.then.1" },
    ];
    for (const target of targets) {
      await fold("actions.1");
      expect(isFolded("actions.1")).toBe(true);
      page.value?.goTo(target);
      await flushPromises();
      expect({ target, isFolded: isFolded("actions.1") }).toEqual({ target, isFolded: false });
    }
  });
});
