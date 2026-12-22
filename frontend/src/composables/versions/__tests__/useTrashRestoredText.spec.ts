// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { TrashRestored } from "@/services/versionsService";

import { useTrashRestoredText, type RestoredText } from "../useTrashRestoredText";

function textFor(back: TrashRestored, before = "automation.bad"): RestoredText {
  let text: RestoredText = { text: "" };
  const Probe = defineComponent({
    setup() {
      text = useTrashRestoredText()(back, before);
      return () => null;
    },
  });
  mount(Probe, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return text;
}

describe("what the trash says right after bringing an entry back (0.17.3, Fund 80)", () => {
  const back = { entityId: "automation.bad", name: "Heizung Bad", still: null };

  it("says what to enter when a trigger reads a value that has a helper there", () => {
    const still = { kind: "fixedOnly" as const, name: "Grenze", reason: "x" };

    expect(textFor({ ...back, still })).toEqual({
      text: "Zurückgeholt. „Heizung Bad“ startet erst, wenn du für „Grenze“ einen festen Wert einträgst.",
    });
  });

  it("says it is back as before when it runs", () => {
    expect(textFor(back)).toEqual({
      text: "„Heizung Bad“ ist wieder da, in Home Assistant neu angelegt.",
    });
  });

  // Owner 22.12.2026 (C5): a new ID can break references, so it is never left out, also not after
  // the sentence of Fund 80; it is the toast's second line
  it("a new entity ID from HA is the second line, also under the sentence what to enter", () => {
    const newId =
      "Home Assistant hat eine neue ID vergeben: automation.bad (vorher automation.old).";
    expect(textFor(back, "automation.old")).toEqual({
      text: "„Heizung Bad“ ist wieder da, in Home Assistant neu angelegt.",
      detail: newId,
    });

    const still = { kind: "fixedOnly" as const, name: "Grenze", reason: "x" };
    expect(textFor({ ...back, still }, "automation.old")).toEqual({
      text: "Zurückgeholt. „Heizung Bad“ startet erst, wenn du für „Grenze“ einen festen Wert einträgst.",
      detail: newId,
    });
  });
});
