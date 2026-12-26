// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { TargetHint } from "@/utils/blueprints/versionTargets";

import BlueprintFillingNote from "../BlueprintFillingNote.vue";

const target = { domain: "automation", path: "homeace/heat.yaml" } as const;
const said = (hints: TargetHint[]) =>
  mount(BlueprintFillingNote, {
    props: { filling: { entityId: "automation.heat", target, number: 2, hints } },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  }).text();

describe("the head's line after „Wert eintragen …“ (0.17.3, Fund 83)", () => {
  it("asks for the missing values only when values are missing", () => {
    expect(said([{ kind: "missing", names: ["Grenze"] }])).toBe(
      "Trag die fehlenden Werte für Version 2 ein. Erst das Speichern stellt die Automation um.",
    );
    expect(said([{ kind: "stillMissing", names: ["Grenze"] }])).toContain("fehlenden Werte");
  });

  it("says why a value needs to be fixed when a trigger reads it", () => {
    const reason = "Grenze: Use of 'states' is not supported in limited templates";
    const why = { kind: "fixedOnly", name: "Grenze", reason } as const;

    expect(said([{ kind: "refused", reason, why }])).toBe(
      "Für Version 2: „Grenze“ braucht hier einen festen Wert, weil ein Auslöser ihn liest; Helfer und Formeln rechnet Home Assistant dort nicht aus. Erst das Speichern stellt die Automation um.",
    );
  });

  it("gives HA's reason when HomeAce did not find it itself, and else only asks to check", () => {
    expect(said([{ kind: "refused", reason: "actions: no" }])).toBe(
      "Home Assistant nimmt die Werte für Version 2 so nicht (actions: no). Erst das Speichern stellt die Automation um.",
    );
    expect(said([{ kind: "still", isUnfinished: false }])).toBe(
      "Prüf die Werte für Version 2. Erst das Speichern stellt die Automation um.",
    );
  });
});
