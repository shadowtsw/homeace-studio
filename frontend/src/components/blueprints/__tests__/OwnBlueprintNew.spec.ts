// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useOwnBlueprintStore, type FreshDraft } from "@/stores/ownBlueprintStore";

import OwnBlueprintNew from "../OwnBlueprintNew.vue";

/** The dialog as plain text: title, text and whatever it holds. */
const DialogStub = defineComponent({
  props: { title: { type: String, default: "" }, text: { type: String, default: "" } },
  setup:
    (props, { slots }) =>
    () =>
      h("div", { "data-dialog": "" }, [
        h("h2", props.title),
        h("p", props.text),
        slots.default?.(),
      ]),
});

function fresh(domain: "automation" | "script", savedAs: unknown = { path: "homeace/a.yaml" }) {
  return {
    target: null,
    base: { name: "A", ingredients: [], sections: [], flow: {} },
    recipe: {
      name: "A",
      description: "",
      author: "",
      sourceUrl: "",
      ingredients: [],
      sections: [],
      flow: {},
    },
    was: {},
    fallbacks: {},
    missing: [],
    ops: [],
    from: { entityId: `${domain}.abend`, name: "Abend", domain },
    originFlow: {},
    thingValues: {},
    savedAs,
    isAdopted: false,
  } as unknown as FreshDraft;
}

function setUp(draft: FreshDraft) {
  const own = useOwnBlueprintStore();
  own.fresh = draft;
  vi.spyOn(own, "adoptValues").mockReturnValue({});
  return mount(OwnBlueprintNew, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: {
        ConfirmDialog: DialogStub,
        OwnIdentityCard: true,
        RecipeView: true,
        SaveFooter: true,
      },
    },
  });
}

beforeEach(() => setActivePinia(createPinia()));

describe("OwnBlueprintNew: a script is called a script (Session 36, R36-10)", () => {
  it("the button and the dialog say „Skript“ for a script", async () => {
    const wrapper = setUp(fresh("script"));
    const button = wrapper.get("[data-own-adopt]");
    expect(button.text()).toBe("Skript auf die Blueprint umstellen …");

    await button.trigger("click");
    await flushPromises();
    expect(wrapper.get("[data-dialog] h2").text()).toBe("Skript auf die Blueprint umstellen?");
  });

  it("an automation keeps its words", () => {
    const wrapper = setUp(fresh("automation"));
    expect(wrapper.get("[data-own-adopt]").text()).toBe("Automation auf die Blueprint umstellen …");
  });

  it("discarding a new blueprint of a script: „Dein Skript bleibt, wie es ist.“", async () => {
    const wrapper = setUp(fresh("script", null));
    await wrapper.get("[data-own-back]").trigger("click");
    expect(wrapper.get("[data-dialog] p").text()).toBe(
      "Die Blueprint ist noch nicht in Home Assistant. Dein Skript bleibt, wie es ist.",
    );
  });
});
