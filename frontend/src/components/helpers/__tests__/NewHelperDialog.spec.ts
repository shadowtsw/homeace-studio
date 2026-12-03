// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import NewHelperDialog from "../NewHelperDialog.vue";

// jsdom lays nothing out, so it has no scrollIntoView
Element.prototype.scrollIntoView = () => undefined;

function setup() {
  const wrapper = mount(NewHelperDialog, {
    props: { initialFolder: null, allPaths: [], isBusy: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    attachTo: document.body,
  });
  const create = () => wrapper.get("form").trigger("submit");
  const nameInput = () => wrapper.get<HTMLInputElement>("input.field-input");
  const pickType = (label: string) =>
    wrapper
      .findAll(".new-helper__type")
      .find((button) => button.text() === label)!
      .trigger("click");

  return { wrapper, create, nameInput, pickType };
}

afterEach(() => {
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
    const [min, max] = wrapper.findAll<HTMLInputElement>(".helper-settings__grid input");
    await min!.setValue("10");
    await max!.setValue("5");

    expect(wrapper.find(".field-problem").exists()).toBe(false);
    await create();

    expect(wrapper.emitted("confirm")).toBeUndefined();
    expect(wrapper.get(".field-problem").text()).toContain("Maximum");
    expect(wrapper.get(".missing-note").text()).toBe("Erst die markierte Einstellung korrigieren");
  });
});
