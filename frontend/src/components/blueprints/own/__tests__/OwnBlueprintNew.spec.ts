// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import de from "@/locales/de";
import { fetchRunning } from "@/services/blueprintsService";
import { checkOwnNames } from "@/services/ownNamesService";
import { useOwnBlueprintStore, type FreshDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";

import OwnBlueprintNew from "../OwnBlueprintNew.vue";

vi.mock("@/services/blueprintsService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchRunning: vi.fn<typeof fetchRunning>(() => Promise.resolve([])),
  };
});
const runningMock = vi.mocked(fetchRunning);
// What the names in its trigger formulas mean (Fund 86): nothing unless a test says so
vi.mock("@/services/ownNamesService", () => ({
  checkOwnNames: vi.fn<typeof checkOwnNames>(() =>
    Promise.resolve({ unknownName: null, nameHints: [] }),
  ),
}));
const namesMock = vi.mocked(checkOwnNames);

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
    skipped: [],
    savedAs,
    isAdopted: false,
  } as unknown as FreshDraft;
}

/** `values`: what switching over would give the blueprint, the automation's own values. */
function setUp(draft: FreshDraft, values: Record<string, unknown> = {}) {
  const own = useOwnBlueprintStore();
  own.fresh = draft;
  vi.spyOn(own, "adoptValues").mockReturnValue(values);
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
// A page left mounted would ask for names on its own timer during a later test (red under load)
enableAutoUnmount(afterEach);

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

describe("OwnBlueprintNew: switching says when it runs right now (Session 36, R36-4)", () => {
  it("running: the dialog says that switching ends the run", async () => {
    runningMock.mockResolvedValueOnce(["automation.abend"]);
    const wrapper = setUp(fresh("automation"));

    await wrapper.get("[data-own-adopt]").trigger("click");
    await flushPromises();

    expect(runningMock).toHaveBeenCalledWith(["automation.abend"]);
    expect(wrapper.get("[data-own-running]").text()).toBe(
      "Läuft gerade: Umstellen bricht den Durchlauf ab",
    );
  });

  it("not running, or the question fails: no line", async () => {
    runningMock.mockResolvedValueOnce([]);
    const wrapper = setUp(fresh("automation"));
    await wrapper.get("[data-own-adopt]").trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-own-running]").exists()).toBe(false);

    runningMock.mockRejectedValueOnce(new Error("weg"));
    const again = setUp(fresh("automation"));
    await again.get("[data-own-adopt]").trigger("click");
    await flushPromises();
    expect(again.find("[data-dialog]").exists()).toBe(true);
    expect(again.find("[data-own-running]").exists()).toBe(false);
  });
});

describe("OwnBlueprintNew: things that stay fixed are named (review 16.12., finding 14)", () => {
  it("names the skipped things before saving, and nothing once saved or when there are none", () => {
    const draft = fresh("automation", null);
    draft.skipped = ["Pumpe", "Filter"];
    const wrapper = setUp(draft);
    expect(wrapper.get("[data-own-skipped]").text()).toContain(
      "Bleibt fest: Pumpe, Filter. Eine Formel nennt es so",
    );

    expect(setUp(fresh("automation", null)).find("[data-own-skipped]").exists()).toBe(false);
    const saved = fresh("automation");
    saved.skipped = ["Pumpe"];
    expect(setUp(saved).find("[data-own-skipped]").exists()).toBe(false);
  });
});

describe("OwnBlueprintNew: a required value the automation has empty (counter-review G1, side point)", () => {
  /** Saved, with one required ingredient „Titel“; the automation's own value is `thingValues`. */
  function withTitle(thingValues: Record<string, unknown>) {
    const draft = fresh("automation");
    draft.recipe = {
      ...draft.recipe,
      formatVersion: 1,
      domain: "automation",
      ingredients: [
        {
          key: "titel",
          name: "Titel",
          description: "",
          selector: { kind: "text", options: {} },
          field: "text",
          role: "required",
          section: null,
        },
      ],
      flow: { actions: [{ action: "notify.notify", data: { title: { "!input": "titel" } } }] },
    } as FreshDraft["recipe"];
    draft.thingValues = thingValues;
    return draft;
  }

  it("empty in the automation: the button says so, not that the automation lacks it", () => {
    const button = setUp(withTitle({ titel: "" })).get("[data-own-adopt]");
    expect(button.attributes("aria-disabled")).toBe("true");
    expect(button.attributes("title")).toBe(
      "Ein Pflichtwert der Blueprint ist bei „Abend“ leer, und leer zählt als fehlend. So würde sie stillstehen.",
    );
  });

  it("a script has its own words (G14 review, H4)", () => {
    const missing = withTitle({});
    missing.from = { ...missing.from, domain: "script" };
    expect(setUp(missing).get("[data-own-adopt]").attributes("title")).toBe(
      "Der Blueprint fehlt ein Pflichtwert, den „Abend“ nicht hat. So würde es stillstehen.",
    );
    const empty = withTitle({ titel: "" });
    empty.from = { ...empty.from, domain: "script" };
    expect(setUp(empty).get("[data-own-adopt]").attributes("title")).toBe(
      "Ein Pflichtwert der Blueprint ist bei „Abend“ leer, und leer zählt als fehlend. So würde es stillstehen.",
    );
  });

  it("no value in the automation (a step of the new blueprint): the sentence as before", () => {
    const button = setUp(withTitle({})).get("[data-own-adopt]");
    expect(button.attributes("title")).toBe(
      "Der Blueprint fehlt ein Pflichtwert, den „Abend“ nicht hat. So würde sie stillstehen.",
    );
  });
});

describe("OwnBlueprintNew: the save line says before saving that switching will be locked (G14 review, H3)", () => {
  /** Not saved yet, with one required ingredient „Titel“. */
  function unsaved(domain: "automation" | "script", thingValues: Record<string, unknown> = {}) {
    const draft = fresh(domain, null);
    const step = { action: "notify.notify", data: { title: { "!input": "titel" } } };
    draft.recipe = {
      ...draft.recipe,
      formatVersion: 1,
      domain,
      ingredients: [
        {
          key: "titel",
          name: "Titel",
          description: "",
          selector: { kind: "text", options: {} },
          field: "text",
          role: "required",
          section: null,
        },
      ],
      flow: domain === "script" ? { sequence: [step] } : { actions: [step] },
    } as FreshDraft["recipe"];
    draft.thingValues = thingValues;
    return draft;
  }

  it("a required value the automation lacks: the note says it, with the lock's reason", () => {
    expect(setUp(unsaved("automation")).get("[data-own-save]").attributes("note")).toBe(
      "Nach dem Speichern lässt sich „Abend“ so nicht umstellen: Der Blueprint fehlt ein Pflichtwert, den „Abend“ nicht hat. So würde sie stillstehen.",
    );
  });

  it("an empty value of a script: its own words", () => {
    expect(
      setUp(unsaved("script", { titel: "" }))
        .get("[data-own-save]")
        .attributes("note"),
    ).toBe(
      "Nach dem Speichern lässt sich „Abend“ so nicht umstellen: Ein Pflichtwert der Blueprint ist bei „Abend“ leer, und leer zählt als fehlend. So würde es stillstehen.",
    );
  });

  it("nothing missing: the note says the automation stays as it is; saving stays allowed", () => {
    const wrapper = setUp(unsaved("automation", { titel: "Hallo" }), { titel: "Hallo" });
    const footer = wrapper.get("[data-own-save]");
    expect(footer.attributes("note")).toBe("„Abend“ bleibt, wie sie ist.");
    const script = setUp(unsaved("script", { titel: "Hallo" }), { titel: "Hallo" });
    expect(script.get("[data-own-save]").attributes("note")).toBe("„Abend“ bleibt, wie es ist.");
    expect(setUp(unsaved("automation")).get("[data-own-save]").attributes("blocked-by")).toBe(
      undefined,
    );
  });

  it("the note goes away once the ingredient is optional (Session 80's proposal)", async () => {
    const wrapper = setUp(unsaved("automation"));
    const note = () => wrapper.get("[data-own-save]").attributes("note");
    expect(note()).toContain("Nach dem Speichern lässt sich „Abend“ so nicht umstellen");

    const ingredient = useOwnBlueprintStore().fresh?.recipe.ingredients[0];
    if (ingredient) ingredient.role = "optional";
    await nextTick();

    expect(note()).toBe("„Abend“ bleibt, wie sie ist.");
  });
});

describe("OwnBlueprintNew: changed on while it was saved the first time (0.17.1)", () => {
  /** In Home Assistant as version 1, the author typed since. */
  function changedOn(): FreshDraft {
    const draft = fresh("automation", null);
    draft.target = { domain: "automation", path: "homeace/a.yaml" };
    draft.base = { ...draft.recipe };
    draft.recipe = { ...draft.recipe, author: "Anna" };
    return draft;
  }

  it("the save line names the change and saves the next version with it as its note", async () => {
    const wrapper = setUp(changedOn());
    const footer = wrapper.findComponent(SaveFooter);

    expect(footer.props("label")).toBe("1 Änderung");
    expect(footer.props("note")).toBe("Autor geändert");
    const save = vi.spyOn(useOwnBlueprintStore(), "save").mockResolvedValue(null);
    footer.vm.$emit("save");
    await flushPromises();
    expect(save).toHaveBeenCalledWith(expect.anything(), { note: "Autor geändert" });
  });

  it("„Verwerfen“ drops the change only and shows the blueprint as saved, without a question", async () => {
    const wrapper = setUp(changedOn());

    wrapper.findComponent(SaveFooter).vm.$emit("discard");
    await nextTick();

    expect(wrapper.find("[data-dialog]").exists()).toBe(false);
    expect(wrapper.find("[data-own-saved]").exists()).toBe(true);
    expect(useOwnBlueprintStore().fresh?.recipe.author).toBe("");
  });

  it("leaving asks nothing: the change waits at the blueprint in the list", async () => {
    const wrapper = setUp(changedOn());

    await wrapper.get("[data-own-back]").trigger("click");

    expect(wrapper.emitted("back")).toEqual([["automation.abend"]]);
    expect([...useOwnBlueprintStore().dirtyKeys]).toEqual(["automation:homeace/a.yaml"]);
  });

  it("not in Home Assistant yet: the save line says so, as before", () => {
    const footer = setUp(fresh("automation", null)).findComponent(SaveFooter);

    expect(footer.props("label")).toBe("Noch nicht in Home Assistant");
  });
});

describe("OwnBlueprintNew: a name HA does not know there, before the first save (0.17.3, Fund 86)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    namesMock.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  const unknownName = { name: "nobody_knows", path: "triggers.0", kind: "template" };
  const said =
    "Der Auslöser „Template“ liest „nobody_knows“. Das kennt Home Assistant beim Auslösen nicht, so würde die Automation nie starten.";

  it("greys „Speichern“ out with the reason before the click, and the click saves nothing", async () => {
    namesMock.mockResolvedValue({ unknownName, nameHints: [] });
    const wrapper = setUp(fresh("automation", null));
    const footer = wrapper.findComponent(SaveFooter);
    expect(footer.props("blockedBy")).toBeNull();

    await vi.advanceTimersByTimeAsync(1000);
    expect(footer.props("blockedBy")).toBe(said);

    const save = vi.spyOn(useOwnBlueprintStore(), "save").mockResolvedValue(null);
    footer.vm.$emit("save");
    await flushPromises();
    expect(save).not.toHaveBeenCalled();
  });

  it("a click before the answer asks first and saves nothing either", async () => {
    namesMock.mockResolvedValue({ unknownName, nameHints: [] });
    const wrapper = setUp(fresh("automation", null));
    const save = vi.spyOn(useOwnBlueprintStore(), "save").mockResolvedValue(null);

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(save).not.toHaveBeenCalled();
    expect(wrapper.findComponent(SaveFooter).props("blockedBy")).toBe(said);
  });

  it("a name that only counts as empty is a hint above the save line; saving goes on", async () => {
    const hint = { ...unknownName, name: "holidays", fails: false };
    namesMock.mockResolvedValue({ unknownName: null, nameHints: [hint] });
    const wrapper = setUp(fresh("automation", null));

    await vi.advanceTimersByTimeAsync(1000);
    expect(wrapper.findComponent(SaveFooter).props("blockedBy")).toBeNull();
    expect(wrapper.get("[data-own-notice=names]").text()).toBe(
      "„holidays“ kennt Home Assistant beim Auslösen nicht, dort zählt es als leer.",
    );
    const save = vi.spyOn(useOwnBlueprintStore(), "save").mockResolvedValue(null);
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("no answer blocks nothing; a saved one is not asked", async () => {
    namesMock.mockRejectedValue(new Error("offline"));
    const wrapper = setUp(fresh("automation", null));
    await vi.advanceTimersByTimeAsync(1000);
    expect(wrapper.findComponent(SaveFooter).props("blockedBy")).toBeNull();

    namesMock.mockClear();
    setUp(fresh("automation"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(namesMock).not.toHaveBeenCalled();
  });
});

describe("OwnBlueprintNew: saving a new blueprint also shows a toast, like every other new thing", () => {
  it("after the save: exactly one toast with the name as plain text", async () => {
    const wrapper = setUp(fresh("automation", null));
    const draft = useOwnBlueprintStore().fresh!;
    draft.recipe = { ...draft.recipe, name: " <b>Abend</b> " };
    vi.spyOn(useOwnBlueprintStore(), "save").mockResolvedValue(null);

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(useToastStore().toasts.map(({ text, tone }) => ({ text, tone }))).toEqual([
      { text: "Blueprint „<b>Abend</b>“ gespeichert.", tone: "success" },
    ]);
  });

  it("a failing save: only the error toast, no success toast", async () => {
    const wrapper = setUp(fresh("automation", null));
    vi.spyOn(useOwnBlueprintStore(), "save").mockRejectedValue(new Error("weg"));

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    const shown = useToastStore().toasts;
    expect(shown).toHaveLength(1);
    expect(shown[0]?.tone).toBe("error");
  });
});
