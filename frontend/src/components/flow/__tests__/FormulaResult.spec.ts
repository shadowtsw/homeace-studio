// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { renderTemplate } from "@/services/templatesService";

import FormulaResult from "../FormulaResult.vue";

vi.mock("@/services/templatesService", () => ({ renderTemplate: vi.fn<typeof renderTemplate>() }));

/** What stands behind "Beobachtet:". */
const watched = (wrapper: ReturnType<typeof setup>) =>
  wrapper.get("[data-formula-watched] > span:last-child").text();

function setup(template: string) {
  return mount(FormulaResult, {
    props: { template, canReplace: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("FormulaResult: „Beobachtet“", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(renderTemplate).mockReset();
  });

  it("names the watched entities", async () => {
    vi.mocked(renderTemplate).mockResolvedValue({
      result: 21.5,
      entities: ["sensor.kitchen"],
      watchesAll: false,
    });
    const wrapper = setup("{{ states('sensor.kitchen') }}");

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(watched(wrapper)).toBe("sensor.kitchen");
    wrapper.unmount();
  });

  it("says „nichts“ for an answer without entities instead of breaking", async () => {
    vi.mocked(renderTemplate).mockResolvedValue({ result: 5 } as never);
    const wrapper = setup("{{ 5 }}");

    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(watched(wrapper)).toBe("nichts");
    expect(wrapper.get("[data-formula-state]").attributes("data-formula-state")).toBe("done");
    wrapper.unmount();
  });
});

describe("FormulaResult in a blueprint (0.17-Fund 72)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(renderTemplate).mockReset();
  });

  it("asks HA nothing for a formula that reads an ingredient, and says why", async () => {
    const wrapper = mount(FormulaResult, {
      props: { template: "{{ states(lux) }}", canReplace: true, inputs: ["Helligkeit"] },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    await vi.advanceTimersByTimeAsync(2000);
    await flushPromises();
    expect(renderTemplate).not.toHaveBeenCalled();
    expect(wrapper.get("[data-formula-state]").text().replace(/\s+/g, " ")).toBe(
      "Ergebnis jetzt: steht erst in der Automation fest, es hängt von „Helligkeit“ ab.",
    );
    wrapper.unmount();
  });
});
