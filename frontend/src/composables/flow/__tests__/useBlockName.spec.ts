// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { DisplayBlock } from "@/types/editor";

import { useBlockName } from "../useBlockName";

function nameOf(block: Partial<DisplayBlock>): string {
  const holder: { name?: string } = {};
  mount(
    {
      setup() {
        holder.name = useBlockName()({
          title: "Leuchte einschalten",
          chips: [],
          raw: {},
          ...block,
        } as unknown as DisplayBlock);
      },
      template: "<div />",
    },
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return holder.name ?? "";
}

const kitchen = { kind: "entity", text: "Küche" } as const;

describe("useBlockName: what a block is called in a message about it (0.17.2)", () => {
  it("is its title with its values, as it stands in the flow", () => {
    const brightness = { kind: "value", label: "Helligkeit", text: "80 %" } as const;
    expect(nameOf({ chips: [kitchen, brightness] })).toBe(
      "Leuchte einschalten Küche Helligkeit 80 %",
    );
  });

  it("is the user's own description, where it has one", () => {
    expect(nameOf({ description: "Licht Küche", chips: [kitchen] })).toBe("Licht Küche");
  });

  it("leaves out what is still missing: that is a question, no name", () => {
    const missing = { kind: "entity", text: "Entität wählen", isMissing: true } as const;
    expect(nameOf({ chips: [missing] })).toBe("Leuchte einschalten");
  });

  it("calls the start of a script and a place for own steps as the flow does", () => {
    const start = { title: "Einschalten", raw: { action: "script.turn_on" } };
    expect(nameOf(start)).toBe(de.flow.scriptStart.title);
    expect(nameOf({ title: "Danach", slot: "after" })).toBe("Platz für eigene Schritte: Danach");
  });
});
