// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { RenderReply } from "@/services/templatesService";

import FormulaEditor from "@/components/flow/FormulaEditor.vue";
import TemplateFields from "@/components/helpers/templates/TemplateFields.vue";

import NewHelperDialog from "../NewHelperDialog.vue";

vi.mock("@/services/groupHelpersService", () => ({
  fetchGroupKinds: vi.fn<() => Promise<string[]>>(() => Promise.resolve(["light", "sensor"])),
  // As HA 2025.8 answers: no "first_available"
  fetchSensorGroupTypes: vi.fn<() => Promise<string[]>>(() =>
    Promise.resolve(["last", "max", "mean", "median", "min", "product", "range", "stdev", "sum"]),
  ),
}));

vi.mock("@/services/templateHelpersService", () => ({
  fetchTemplateWords: vi.fn<() => Promise<never>>(() => Promise.reject(new Error("offline"))),
}));
// The answer as the backend sends it (`RenderReply`)
vi.mock("@/services/templatesService", () => ({
  renderTemplate: vi.fn<() => Promise<RenderReply>>(() =>
    Promise.resolve({ result: "1", entities: [], watchesAll: false }),
  ),
}));

// jsdom lays nothing out, so it has no scrollIntoView
Element.prototype.scrollIntoView = () => undefined;

/** Unmounted after each test, so no timer of "Ergebnis jetzt" answers into the next one. */
const mounted: { unmount: () => void }[] = [];

function setup() {
  const wrapper = mount(NewHelperDialog, {
    props: { initialFolder: null, allPaths: [], isBusy: false, isTechnicalDetailsVisible: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    attachTo: document.body,
  });
  mounted.push(wrapper);
  const create = () => wrapper.get("form").trigger("submit");
  const nameInput = () => wrapper.get<HTMLInputElement>("input.field-input");
  const pickType = (label: string) =>
    wrapper
      .findAll(".new-helper__type")
      .find((button) => button.text() === label)!
      .trigger("click");

  return { wrapper, create, nameInput, pickType };
}

beforeEach(() => setActivePinia(createPinia()));

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = "";
});

describe("NewHelperDialog: required fields", () => {
  it("shows the name with * and a dimmed but clickable button", () => {
    const { wrapper } = setup();

    expect(wrapper.get(".field-label--required").text()).toBe("Name");
    const button = wrapper.get(".btn--primary");
    expect(button.classes()).toContain("btn--dimmed");
    expect(button.attributes("disabled")).toBeUndefined();
  });

  it("on a click without a name creates nothing, marks the name and puts the cursor there", async () => {
    const { wrapper, create, nameInput } = setup();
    (document.activeElement as HTMLElement | null)?.blur();

    await create();
    await nextTick();

    expect(wrapper.emitted("confirm")).toBeUndefined();
    expect(nameInput().classes()).toContain("is-missing");
    expect(nameInput().attributes("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(nameInput().element);
    expect(wrapper.get(".missing-note").text()).toBe("Noch offen: Name");

    await nameInput().setValue("Licht");

    expect(nameInput().classes()).not.toContain("is-missing");
    expect(wrapper.find(".missing-note").exists()).toBe(false);
  });

  it("names every empty required field of a selection, then creates once all are filled", async () => {
    const { wrapper, create, nameInput, pickType } = setup();
    await pickType("Auswahl");

    await create();

    expect(wrapper.get(".missing-note").text()).toBe("Noch offen: Name, Optionen");
    const options = wrapper.findAll<HTMLInputElement>(".helper-settings__option input");
    expect(options.every((option) => option.classes().includes("is-missing"))).toBe(true);

    await nameInput().setValue("Modus");
    await options[0]!.setValue("Tag");
    await options[1]!.setValue("Nacht");
    await create();

    expect(wrapper.emitted("confirm")?.[0]?.[0]).toMatchObject({
      type: "input_select",
      name: "Modus",
      settings: { options: ["Tag", "Nacht"] },
    });
  });

  it("names a wrong value only after a click and creates nothing", async () => {
    const { wrapper, create, nameInput, pickType } = setup();
    await pickType("Zahl");
    await nameInput().setValue("Helligkeit");
    const [min, max] = wrapper.findAll<HTMLInputElement>(".helper-settings__field input");
    await min!.setValue("10");
    await max!.setValue("5");

    expect(wrapper.find(".field-problem").exists()).toBe(false);
    await create();

    expect(wrapper.emitted("confirm")).toBeUndefined();
    expect(wrapper.get(".field-problem").text()).toContain("Maximum");
    expect(wrapper.get(".missing-note").text()).toBe("Erst die markierte Einstellung korrigieren");
  });
});

describe("NewHelperDialog: required fields of a group", () => {
  it("names the name and the kind, then the type of a sensor group", async () => {
    const { wrapper, create, nameInput, pickType } = setup();
    await pickType("Gruppe");
    await flushPromises();

    expect(wrapper.findAll(".field-label--required").map((label) => label.text())).toEqual([
      "Name",
      "Art der Gruppe",
    ]);
    await create();

    expect(wrapper.emitted("confirmGroup")).toBeUndefined();
    expect(wrapper.get(".missing-note").text()).toBe("Noch offen: Name, Art der Gruppe");
    expect(wrapper.get(".group-kind-field .field-input").classes()).toContain("is-missing");

    await nameInput().setValue("Temperaturen");
    await wrapper.get(".group-kind-field button.field-input").trigger("click");
    const sensor = wrapper
      .findAll("[role=option]")
      .find((option) => option.text() === "Sensor-Gruppe")!;
    await sensor.trigger("mousedown");

    expect(wrapper.find(".group-kind-field .is-missing").exists()).toBe(false);
    expect(wrapper.get(".missing-note").text()).toBe("Noch offen: Typ");
    await create();

    expect(wrapper.emitted("confirmGroup")).toBeUndefined();
    expect(wrapper.findAll(".field-label--required").map((label) => label.text())).toContain("Typ");
  });

  it("offers the types of HA's form in its order, the order hint only with first_available", async () => {
    const { wrapper, pickType } = setup();
    await pickType("Gruppe");
    await flushPromises();
    await wrapper.get(".group-kind-field button.field-input").trigger("click");
    await wrapper
      .findAll("[role=option]")
      .find((option) => option.text() === "Sensor-Gruppe")!
      .trigger("mousedown");
    await flushPromises();

    const typeField = wrapper
      .findAll(".group-fields__field")
      .find((field) => field.text().startsWith("Typ"))!;
    await typeField.get("button.field-input").trigger("click");

    expect(typeField.findAll("[role=option]").map((option) => option.text())).toEqual([
      "Aktuellster Wert",
      "Maximum",
      "Arithmetisches Mittel",
      "Median",
      "Minimum",
      "Produkt",
      "Spannweite",
      "Standardabweichung",
      "Summe",
    ]);
    expect(wrapper.text()).not.toContain("Die Reihenfolge zählt");
  });
});

describe("NewHelperDialog: a template helper (0.17 K4)", () => {
  it("names a missing formula after a click, keeps it when the kind changes, then creates", async () => {
    const { wrapper, create, nameInput, pickType } = setup();
    await pickType("Template");
    await nameInput().setValue("Zu kalt");
    await create();

    expect(wrapper.emitted("confirmTemplate")).toBeUndefined();
    expect(wrapper.text()).toContain(de.templateHelper.problems.stateEmpty);

    wrapper.findComponent(FormulaEditor).vm.$emit("update:modelValue", "{{ 3 < 15 }}");
    await nextTick();
    const kinds = wrapper.findAll("[data-template-kind-choice] button");
    expect(kinds.map((kind) => kind.text())).toEqual(["Sensor", "Binärsensor"]);
    await kinds[1]!.trigger("click");
    expect(wrapper.findComponent(TemplateFields).props("kind")).toBe("binary_sensor");
    await create();

    expect(wrapper.emitted("confirmTemplate")?.[0]?.[0]).toEqual({
      name: "Zu kalt",
      icon: undefined,
      categoryPath: null,
      kind: "binary_sensor",
      settings: { state: "{{ 3 < 15 }}", deviceClass: null },
    });
    expect(wrapper.emitted("confirm")).toBeUndefined();
  });
});
