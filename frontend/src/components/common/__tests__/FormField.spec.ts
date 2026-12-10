// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref, useTemplateRef } from "vue";

import { useRequiredFields } from "@/composables/forms/useRequiredFields";

import FormField from "../FormField.vue";
import FormSection from "../FormSection.vue";

/** A small form like "Neu aus Blueprint": a required name in a card with a heading. */
const NameForm = defineComponent({
  components: { FormField, FormSection },
  setup() {
    const name = ref("");
    const nameInput = useTemplateRef<HTMLInputElement>("nameInput");
    const required = useRequiredFields(() => [
      {
        key: "name",
        label: "Name",
        isEmpty: name.value === "",
        focusTarget: () => nameInput.value,
      },
    ]);
    return { name, required };
  },
  template: `
    <FormSection title="Identität">
      <FormField v-slot="{ field }" label="Name" is-required hint="So heißt sie in HA">
        <input
          ref="nameInput"
          v-bind="field"
          v-model="name"
          class="field-input"
          :class="{ 'is-missing': required.isMarked('name') }"
        />
      </FormField>
      <FormField label="Bereich" is-half><input class="field-input" data-area /></FormField>
    </FormSection>
  `,
});

describe("FormField", () => {
  it("names its input: label above, '*' and aria-required, the hint described", () => {
    const wrapper = mount(NameForm);
    const input = wrapper.get("input:not([data-area])");
    const label = wrapper.get("label");

    expect(wrapper.get(".form-section__title").text()).toBe("Identität");
    expect(label.text()).toBe("Name");
    expect(label.classes()).toContain("field-label--required");
    expect(label.attributes("for")).toBe(input.attributes("id"));
    expect(input.attributes("aria-required")).toBe("true");
    expect(wrapper.get(`#${input.attributes("aria-describedby")}`).text()).toBe(
      "So heißt sie in HA",
    );
  });

  it("lets useRequiredFields mark the input and put the cursor into it through the slot", async () => {
    const wrapper = mount(NameForm, { attachTo: document.body });
    const input = wrapper.get("input:not([data-area])");

    expect((wrapper.vm as unknown as { required: { check: () => boolean } }).required.check()).toBe(
      false,
    );
    await nextTick();
    await nextTick();

    expect(input.classes()).toContain("is-missing");
    expect(document.activeElement).toBe(input.element);
    wrapper.unmount();
  });

  it("shares the row only when half, and names a group of controls by its label", () => {
    const wrapper = mount(FormField, {
      props: { label: "Labels", isGroup: true, problem: "Zu viele" },
      slots: { default: "<button>+ Label</button>" },
    });

    expect(wrapper.classes()).not.toContain("form-field--half");
    expect(wrapper.attributes("role")).toBe("group");
    expect(wrapper.get(`#${wrapper.attributes("aria-labelledby")}`).text()).toBe("Labels");
    expect(wrapper.find("label").exists()).toBe(false);
    expect(wrapper.get(".field-problem").text()).toBe("Zu viele");
  });

  it("keeps a silent line for the problem when reserved, so a dialog does not grow", async () => {
    const wrapper = mount(FormField, {
      props: { label: "Name", isProblemReserved: true },
      slots: { default: `<input class="field-input" />` },
    });

    expect(wrapper.get(".field-problem").text()).toBe("");
    expect(wrapper.get(".field-problem").attributes("aria-hidden")).toBe("true");

    await wrapper.setProps({ problem: "Gibt es schon" });
    expect(wrapper.get(".field-problem").text()).toBe("Gibt es schon");
    expect(wrapper.get(".field-problem").attributes("aria-hidden")).toBeUndefined();
  });
});
