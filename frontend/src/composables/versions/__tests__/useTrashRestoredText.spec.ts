// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { TrashRestored } from "@/services/versionsService";

import { useTrashRestoredText } from "../useTrashRestoredText";

function textFor(back: TrashRestored, before = "automation.bad"): string {
  let text = "";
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

    expect(textFor({ ...back, still })).toBe(
      "Zurückgeholt. „Heizung Bad“ startet erst, wenn du für „Grenze“ einen festen Wert einträgst.",
    );
  });

  it("names a run setting HA does not take", () => {
    const still = {
      kind: "runSetting" as const,
      setting: "max" as const,
      value: "1",
      name: "Läufe",
    };

    expect(textFor({ ...back, still })).toMatch(
      /^Zurückgeholt\. Home Assistant führt „Heizung Bad“ erst aus, wenn du die Werte änderst: „Läufe“/,
    );
  });

  it("says it is back as before when it runs, with a new entity ID when HA gave one", () => {
    expect(textFor(back)).toBe("„Heizung Bad“ ist wieder da, in Home Assistant neu angelegt.");
    expect(textFor(back, "automation.old")).toContain("(vorher automation.old)");
  });
});
