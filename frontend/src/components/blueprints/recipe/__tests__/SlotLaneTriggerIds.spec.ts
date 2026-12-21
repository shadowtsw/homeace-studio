// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  };
});

window.CSS ??= {} as typeof CSS;
window.CSS.escape ??= (value: string) => value;
Element.prototype.scrollIntoView ??= () => undefined;

/**
 * Session 109, gap 3: in a place for own triggers the window of a trigger's ID did not say that
 * another trigger has the typed ID already, as the flow editor does (Session 108, finding 2). HA
 * takes both, and every "Ausgelöst durch" asking for it then lets both through, the blueprint's
 * own conditions too.
 */

const startedBy = {
  key: "started_by",
  name: "Auch ausgelöst von",
  description: "",
  selector: { kind: "trigger", options: {} },
  field: "slot",
  role: "optional",
  section: null,
  default: [],
} as unknown as Ingredient;

const recipe = {
  domain: "automation",
  ingredients: [startedBy],
  sections: [],
  flow: {
    triggers: [
      { trigger: "event", event_type: "tuer_auf", id: "tuer" },
      { "!input": "started_by" },
    ],
    conditions: [{ condition: "trigger", id: "tuer" }],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.hall" } }],
  },
} as unknown as Recipe;

const ownA = { trigger: "event", event_type: "taste_a", id: "eins" };
const ownB = { trigger: "event", event_type: "taste_b", id: "zwei" };

function setup() {
  const wrapper = mount(RecipeView, {
    props: {
      recipe,
      flowId: "fill:automation:homeace/tuer.yaml",
      isTechnicalDetailsVisible: false,
      values: { started_by: [ownA, ownB] },
      isFilling: true,
    },
    attachTo: document.body,
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
  const lane = () => wrapper.get("[data-slot-lane='started_by']");
  const liveNote = () => wrapper.find("[data-chip-live-note]");
  const type = (text: string) => wrapper.get(".chip-editor input").setValue(text);
  return { wrapper, lane, liveNote, type };
}

describe("the ID of a trigger in a place for own triggers (Session 109, gap 3)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("says that another trigger of the place or of the blueprint has the typed ID", async () => {
    const { lane, liveNote, type } = setup();
    await flushPromises();

    await lane().get("[data-path='triggers.0.id']").trigger("click");
    await flushPromises();
    expect(liveNote().exists()).toBe(true);
    expect(liveNote().text()).toBe("");

    await type("zwei");
    expect(liveNote().text()).toMatch(/^Diese ID hat schon „[^“]*taste_b[^“]*“\./);
    await type("tuer");
    expect(liveNote().text()).toMatch(/^Diese ID hat schon „[^“]*tuer_auf[^“]*“\./);
    await type("drei");
    expect(liveNote().text()).toBe("");
  });

  it("still takes the ID, into the place's own steps only", async () => {
    const { wrapper, lane, type } = setup();
    await flushPromises();

    await lane().get("[data-path='triggers.0.id']").trigger("click");
    await flushPromises();
    await type("tuer");
    await wrapper
      .findAll(".chip-editor button")
      .find((item) => item.text() === "Übernehmen")
      ?.trigger("click");
    await flushPromises();

    expect(wrapper.emitted("set-value")).toEqual([["started_by", [{ ...ownA, id: "tuer" }, ownB]]]);
  });
});
