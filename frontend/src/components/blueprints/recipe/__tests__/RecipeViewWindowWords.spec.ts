// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, reactive, ref } from "vue";
import { createI18n } from "vue-i18n";

import { emptyRecipe, type Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { DeviceWords } from "@/types/editor";
import { plainCopy } from "@/utils/plainCopy";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => ({
  ...(await original<object>()),
  fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(() => Promise.resolve({})),
}));

const ingredients = [
  {
    key: "button",
    name: "Button",
    description: "",
    selector: { kind: "entity", options: {} },
    field: "thing",
    role: "required",
    section: null,
  },
  {
    key: "wait",
    name: "Wait",
    description: "",
    selector: { kind: "duration", options: {} },
    field: "duration",
    role: "optional",
    default: { hours: 0, minutes: 0, seconds: 5 },
    section: null,
  },
] as unknown as Ingredient[];

/** The page of an own blueprint; `marked` as the page around it holds it. */
async function openPage() {
  const recipe = {
    ...emptyRecipe("automation"),
    name: "Hall",
    ingredients,
    flow: {
      triggers: [{ trigger: "state", entity_id: { "!input": "button" } }],
      conditions: [],
      actions: [{ delay: { "!input": "wait" } }],
    },
  };
  const draft = reactive({
    target: null,
    base: recipe,
    recipe,
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    baseHash: null,
  }) as unknown as OwnDraft;
  const marked = ref<string | null>(null);
  const Page = defineComponent({
    setup: () => () =>
      h(RecipeView, {
        recipe: draft.recipe,
        draft,
        marked: marked.value,
        "onUpdate:marked": (key: string | null) => (marked.value = key),
        flowId: "automation:homeace/hall.yaml",
        isTechnicalDetailsVisible: false,
      }),
  });
  mount(Page, {
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();

  const field = (name: string) =>
    document.querySelector<HTMLInputElement>(`[data-ingredient-window] [${name}]`)!;
  return {
    draft,
    marked,
    field,
    of: (key: string) => draft.recipe.ingredients.find((item) => item.key === key)!,
    async open(key: string) {
      document.querySelector<HTMLElement>(`[data-tile="${key}"]`)?.click();
      await flushPromises();
    },
    /** One more key in a field, which keeps the cursor. */
    async type(name: string, text: string) {
      field(name).value = text;
      field(name).dispatchEvent(new Event("input"));
      await flushPromises();
    },
    async leave(name: string) {
      field(name).dispatchEvent(new Event("change"));
      field(name).dispatchEvent(new Event("blur"));
      await flushPromises();
    },
    /** The default's duration through the flow's fields: hours, minutes, seconds, then "Übernehmen". */
    async setDuration(parts: number[]) {
      document.querySelector<HTMLElement>("[data-ingredient-window] [data-fill-duration]")?.click();
      await flushPromises();
      const inputs = document.querySelectorAll<HTMLInputElement>(".chip-editor__duration input");
      parts.forEach((part, index) => {
        inputs[index]!.value = String(part);
        inputs[index]!.dispatchEvent(new Event("input"));
      });
      await flushPromises();
      document.querySelector<HTMLElement>(".chip-editor .btn--primary")?.click();
      await flushPromises();
    },
    /** Home Assistant's answer draws the page anew: the same recipe as another object. */
    async drawAnew() {
      draft.recipe = plainCopy(draft.recipe);
      await flushPromises();
    },
  };
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  document.body.innerHTML = "";
});

/** Counter-review Session 123, finding 1: what was typed while saving ended went nowhere. */
describe("the window of an ingredient writes to the ingredient it shows (0.17.1)", () => {
  it("name, explanation and default, also once nothing is marked any more", async () => {
    const page = await openPage();
    await page.open("wait");
    page.marked.value = null;
    await flushPromises();

    await page.type("data-window-name", "Delay");
    await page.leave("data-window-name");
    await page.type("data-window-description", "Until the light goes");
    await page.leave("data-window-description");
    await page.setDuration([0, 0, 10]);

    expect(page.of("wait")).toMatchObject({
      name: "Delay",
      description: "Until the light goes",
      default: { hours: 0, minutes: 0, seconds: 10 },
    });
    expect(page.of("button").name).toBe("Button");
  });

  it("another ingredient marked meanwhile does not get what the window says", async () => {
    const page = await openPage();
    await page.open("button");
    page.marked.value = "wait";
    await flushPromises();
    await page.type("data-window-name", "Switch at the door");

    expect(page.of("button").name).toBe("Switch at the door");
    expect(page.of("wait").name).toBe("Wait");
  });

  it("text still being typed is in the draft, and the field keeps it when the page is drawn anew", async () => {
    const page = await openPage();
    await page.open("button");
    await page.type("data-window-name", "Switch ");
    expect(page.of("button").name).toBe("Switch");

    await page.drawAnew();
    // The space before the next word is not taken away
    expect(page.field("data-window-name").value).toBe("Switch ");
    await page.leave("data-window-name");
    expect(page.field("data-window-name").value).toBe("Switch");
  });

  it("a name left empty is the one from before", async () => {
    const page = await openPage();
    await page.open("button");
    await page.type("data-window-name", "B");
    await page.type("data-window-name", "");
    expect(page.field("data-window-name").value).toBe("");
    await page.leave("data-window-name");

    expect(page.of("button").name).toBe("Button");
    expect(page.field("data-window-name").value).toBe("Button");
  });

  it("a duration opens the fields of the flow; five minutes are five minutes (Fund 76)", async () => {
    const page = await openPage();
    await page.open("wait");
    expect(page.field("data-fill-duration").textContent?.trim()).toBe("5 s");
    await page.setDuration([0, 5, 0]);
    expect(page.of("wait").default).toEqual({ hours: 0, minutes: 5, seconds: 0 });
    expect(page.field("data-fill-duration").textContent?.trim()).toBe("5 min");
  });

  it("a text HA does not read stays a text field, until what is typed is left", async () => {
    const page = await openPage();
    page.draft.recipe.ingredients = page.draft.recipe.ingredients.map((item) =>
      item.key === "wait" ? { ...item, default: "soon" } : item,
    );
    await page.open("wait");
    expect(page.field("data-fill-input").value).toBe("soon");
    page.field("data-fill-input").dispatchEvent(new Event("focus"));
    await page.type("data-fill-input", "0:05:00");
    // A duration now, but the field does not turn into a chip under the cursor
    expect(page.of("wait").default).toBe("0:05:00");
    expect(page.field("data-fill-input").tagName).toBe("INPUT");
    await page.leave("data-fill-input");
    expect(page.field("data-fill-duration").textContent?.trim()).toBe("5 min");
  });
});
