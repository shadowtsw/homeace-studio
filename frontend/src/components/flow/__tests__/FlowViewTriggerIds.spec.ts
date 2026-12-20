// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, h, ref } from "vue";
import { createI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import de from "@/locales/de";
import type { EditorCatalog, FlowChange } from "@/types/editor";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { toDisplayFlow } from "@/utils/flow/toDisplayFlow";

import FlowView from "../FlowView.vue";

// jsdom lays nothing out, so it watches neither sizes nor media, and scrolls nowhere
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;
Element.prototype.scrollIntoView ??= () => undefined;

type Config = Record<string, unknown>;

const catalog = { triggers: {}, conditions: {}, actions: {} } as unknown as EditorCatalog;
const MOTION = "binary_sensor.flur_bewegung";
const motion = (to: string, extra: Config = {}) => ({
  trigger: "state",
  entity_id: MOTION,
  to,
  ...extra,
});
const asks = (id: unknown) => ({ condition: "trigger", id });
/** HA's if block; HA itself names its branch "then", this is real HA config. */
const ifThen = (conditions: unknown[]) => ({
  if: conditions,
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
});

/** The flow view on a config that takes every change, as the editor store does with its draft. */
function setup(start: Config, { isEditable = true } = {}) {
  const config = ref<Config>(start);
  const sent: FlowChange[] = [];
  const Page = defineComponent(() => {
    const texts = useFlowTexts();
    const flow = computed(() =>
      toDisplayFlow({
        flow: {
          entityId: "automation.flurlicht",
          kind: "automation",
          config: config.value,
          entityNames: { [MOTION]: "Flur Bewegung" },
          isEditable,
        },
        catalog,
        texts: texts.value,
      }),
    );
    return () =>
      h(FlowView, {
        entityId: "automation.flurlicht",
        flow: flow.value,
        kind: "automation",
        isLoading: false,
        hasError: false,
        isEditable,
        isTechnicalDetailsVisible: false,
        catalog,
        areaId: null,
        onChange: (change: FlowChange) => {
          sent.push(change);
          config.value = applyFlowChange({ config: config.value, change });
        },
      });
  });
  const wrapper = mount(Page, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
    attachTo: document.body,
  });
  const chip = (path: string) => wrapper.find(`[data-path="${path}"]`);
  const lines = () =>
    wrapper.findAll(".chip-editor .choice-list__item").map((item) => ({
      label: item.find(".choice-list__main > span").text(),
      sub: item.find("small").text(),
      isOn: item.attributes("aria-selected") === "true",
    }));
  const button = (text: string) =>
    wrapper.findAll(".chip-editor button").find((item) => item.text() === text);
  const liveNote = () => wrapper.find("[data-chip-live-note]");

  return { wrapper, config, sent, chip, lines, button, liveNote };
}

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => {
  document.body.innerHTML = "";
});

describe("'Ausgelöst durch' in the flow view (0.17.0, G2)", () => {
  const flurlicht = (): Config => ({
    triggers: [motion("on"), motion("off", { id: "flur_aus", for: "00:05:00" })],
    conditions: [asks("flur_aus")],
    actions: [],
  });

  it("lists the triggers by their sentences and gives a picked one its ID in the same change", async () => {
    const { chip, lines, button, sent, config, wrapper } = setup(flurlicht());

    expect(chip("conditions.0.id").text()).toBe(
      "„Zustand ändert sich Flur Bewegung zu off für 5 min“",
    );
    await chip("conditions.0.id").trigger("click");
    expect(wrapper.find(".chip-editor__title").text()).toBe("Ausgelöst durch");
    expect(lines()).toEqual([
      {
        label: "Zustand ändert sich Flur Bewegung zu on",
        sub: "bekommt die ID „Flur Bewegung · on“",
        isOn: false,
      },
      {
        label: "Zustand ändert sich Flur Bewegung zu off für 5 min",
        sub: "ID „flur_aus“",
        isOn: true,
      },
    ]);

    await wrapper.findAll(".chip-editor .choice-list__item")[0]?.trigger("click");
    await button("Übernehmen")?.trigger("click");

    expect(sent).toEqual([
      { type: "set", path: ["conditions", 0, "id"], value: ["flur_aus", "Flur Bewegung · on"] },
      { type: "set", path: ["triggers", 0, "id"], value: "Flur Bewegung · on" },
    ]);
    expect((config.value.triggers as Config[])[0]?.id).toBe("Flur Bewegung · on");
    // The trigger shows its new ID in its quiet line, and it lights up once it is drawn
    expect(chip("triggers.0.id").text()).toBe("ID „Flur Bewegung · on“");
    expect(chip("triggers.0.id").classes()).toContain("is-flashing");
  });

  it("takes another ID typed below, and keeps one no trigger has to take away", async () => {
    const { chip, lines, button, sent, wrapper } = setup({
      ...flurlicht(),
      conditions: [asks(["flur_aus", "abend"])],
    });

    expect(wrapper.findAll('[data-path="conditions.0.id"]').map((item) => item.text())).toEqual([
      "„Zustand ändert sich Flur Bewegung zu off für 5 min“",
      "Kein Auslöser hat die ID „abend“",
    ]);
    await chip("conditions.0.id").trigger("click");
    expect(lines().at(-1)).toEqual({
      label: "abend",
      sub: "Kein Auslöser hat diese ID",
      isOn: true,
    });

    await wrapper.find("[data-trigger-id-other]").setValue("nacht");
    await wrapper.find("[data-trigger-id-other]").trigger("keydown", { key: "Enter" });
    expect(lines().at(-1)).toMatchObject({ label: "nacht", isOn: true });
    await button("Übernehmen")?.trigger("click");

    expect(sent).toEqual([
      { type: "set", path: ["conditions", 0, "id"], value: ["flur_aus", "abend", "nacht"] },
    ]);
  });

  it("counts an ID still standing in 'Andere ID …' on 'Übernehmen' (Session 108, finding 1)", async () => {
    const { chip, button, sent, wrapper } = setup(flurlicht());

    await chip("conditions.0.id").trigger("click");
    await wrapper.find("[data-trigger-id-other]").setValue(" nacht ");
    await button("Übernehmen")?.trigger("click");

    expect(sent).toEqual([
      { type: "set", path: ["conditions", 0, "id"], value: ["flur_aus", "nacht"] },
    ]);
    expect(wrapper.find(".chip-editor").exists()).toBe(false);
  });

  it("applies on Enter once the field for another ID is empty, as the value window does", async () => {
    const { chip, sent, wrapper } = setup(flurlicht());

    await chip("conditions.0.id").trigger("click");
    // Found anew each time: the stubbed teleport draws the window again on every change
    const other = () => wrapper.find("[data-trigger-id-other]");
    await other().setValue("nacht");
    await other().trigger("keydown", { key: "Enter" });
    expect(sent).toEqual([]);
    await other().trigger("keydown", { key: "Enter" });

    expect(sent).toEqual([
      { type: "set", path: ["conditions", 0, "id"], value: ["flur_aus", "nacht"] },
    ]);
  });

  it("says before 'Übernehmen' that a formula reads the number a picked trigger loses (finding 7)", async () => {
    const { chip, liveNote, wrapper } = setup({
      triggers: [motion("on"), motion("off", { id: "flur_aus" }), motion("open")],
      conditions: [asks("flur_aus")],
      actions: [ifThen(["{{ trigger.id == '0' }}"])],
    });

    await chip("conditions.0.id").trigger("click");
    // Nothing picked loses its number yet; the room for the line is there
    expect(liveNote().text()).toBe("");
    await wrapper.findAll(".chip-editor .choice-list__item")[0]?.trigger("click");
    expect(liveNote().text()).toBe("Eine Formel liest die ID: dort bleibt „0“ stehen.");
    await wrapper.findAll(".chip-editor .choice-list__item")[2]?.trigger("click");
    expect(liveNote().text()).toBe("Eine Formel liest die IDs: dort bleiben „0“, „2“ stehen.");
  });

  it("finds that formula outside the blocks too, and keeps no room without one", async () => {
    const formula = setup({ ...flurlicht(), variables: { who: "{{ trigger.id }}" } });
    await formula.chip("conditions.0.id").trigger("click");
    await formula.wrapper.findAll(".chip-editor .choice-list__item")[0]?.trigger("click");
    expect(formula.liveNote().text()).toBe("Eine Formel liest die ID: dort bleibt „0“ stehen.");
    formula.wrapper.unmount();

    const plain = setup(flurlicht());
    await plain.chip("conditions.0.id").trigger("click");
    expect(plain.liveNote().exists()).toBe(false);
  });

  it("shows a trigger's ID also where the flow is only read, without opening anything", () => {
    const { chip, wrapper } = setup(flurlicht(), { isEditable: false });

    expect(chip("triggers.1.id").element.tagName).toBe("SPAN");
    expect(chip("triggers.1.id").text()).toBe("ID „flur_aus“");
    expect(wrapper.find(".flow-block-chip--add").exists()).toBe(false);
  });
});

describe("a trigger's ID chip (0.17.0, G2)", () => {
  const flow = (): Config => ({
    triggers: [motion("on", { id: "flur" })],
    conditions: [asks("flur")],
    actions: [ifThen([asks(["flur", "x"])])],
  });

  it("says which conditions follow, and greys out 'Entfernen' while they ask for it", async () => {
    const { chip, button, wrapper } = setup(flow());

    await chip("triggers.0.id").trigger("click");
    expect(wrapper.find("[data-chip-note]").text()).toBe(
      "2 Bedingungen „Ausgelöst durch“ ziehen mit.",
    );
    expect(wrapper.find("[data-keep-reason]").text()).toBe(
      "Wird von 2 Bedingungen „Ausgelöst durch“ benutzt.",
    );
    expect(button("Entfernen")?.attributes("disabled")).toBeDefined();
  });

  it("renames the ID in every condition in the same change", async () => {
    const { chip, button, sent, config, wrapper } = setup(flow());

    await chip("triggers.0.id").trigger("click");
    await wrapper.find(".chip-editor input").setValue("Flur an");
    await button("Übernehmen")?.trigger("click");

    expect(sent).toEqual([
      { type: "set", path: ["triggers", 0, "id"], value: "Flur an" },
      { type: "set", path: ["conditions", 0, "id"], value: "Flur an" },
      { type: "set", path: ["actions", 0, "if", 0, "id"], value: ["Flur an", "x"] },
    ]);
    expect(config.value.conditions).toEqual([asks("Flur an")]);
  });

  it("says while typing that another trigger has the ID, and still takes it (finding 2)", async () => {
    const { chip, button, sent, liveNote, wrapper } = setup({
      triggers: [motion("on", { id: "an" }), motion("off", { id: "aus" }), motion("open")],
      conditions: [asks("aus")],
    });
    const type = (text: string) => wrapper.find(".chip-editor input").setValue(text);

    await chip("triggers.1.id").trigger("click");
    expect(liveNote().text()).toBe("");
    await type("an");
    expect(liveNote().text()).toBe(
      "Diese ID hat schon „Zustand ändert sich Flur Bewegung zu on“. Bedingungen gelten dann für beide.",
    );
    // A trigger without an ID has its number
    await type("2");
    expect(liveNote().text()).toContain("„Zustand ändert sich Flur Bewegung zu open“");
    await type("ander");
    expect(liveNote().text()).toBe("");

    await type("an");
    await button("Übernehmen")?.trigger("click");
    expect(sent).toEqual([
      { type: "set", path: ["triggers", 1, "id"], value: "an" },
      { type: "set", path: ["conditions", 0, "id"], value: "an" },
    ]);
  });

  it("names every trigger that has the typed ID, and keeps no room for the only trigger", async () => {
    const shared = setup({
      triggers: [motion("on", { id: "x" }), motion("off", { id: "x" }), motion("open")],
    });
    await shared.wrapper.findAll(".flow-block-chip--add").at(-1)?.trigger("click");
    await shared.wrapper
      .findAll(".chip-editor .choice-list__item")
      .find((item) => item.text() === "ID")
      ?.trigger("click");
    await shared.wrapper.find(".chip-editor input").setValue("x");
    expect(shared.liveNote().text()).toBe(
      "Diese ID haben schon „Zustand ändert sich Flur Bewegung zu on“, „Zustand ändert sich Flur Bewegung zu off“. Bedingungen gelten dann für alle.",
    );
    shared.wrapper.unmount();

    const only = setup(flow());
    await only.chip("triggers.0.id").trigger("click");
    expect(only.liveNote().exists()).toBe(false);
  });

  it("keeps an ID a condition asks for when its field is emptied", async () => {
    const { chip, button, sent, wrapper } = setup(flow());

    await chip("triggers.0.id").trigger("click");
    await wrapper.find(".chip-editor input").setValue("");
    await button("Übernehmen")?.trigger("click");

    expect(sent).toEqual([]);
    expect(wrapper.find(".chip-editor").exists()).toBe(false);
  });

  it("offers 'ID' behind '+ Option' where a trigger has none", async () => {
    const { wrapper, button, sent } = setup({ triggers: [motion("on")], conditions: [asks("0")] });

    await wrapper.find(".flow-block-chip--add").trigger("click");
    await wrapper
      .findAll(".chip-editor .choice-list__item")
      .find((item) => item.text() === "ID")
      ?.trigger("click");
    expect(wrapper.find("[data-chip-note]").text()).toBe(
      "1 Bedingung „Ausgelöst durch“ zieht mit.",
    );
    await wrapper.find(".chip-editor input").setValue("Flur an");
    await button("Übernehmen")?.trigger("click");

    expect(sent).toEqual([
      { type: "set", path: ["triggers", 0, "id"], value: "Flur an" },
      { type: "set", path: ["conditions", 0, "id"], value: "Flur an" },
    ]);
  });
});
