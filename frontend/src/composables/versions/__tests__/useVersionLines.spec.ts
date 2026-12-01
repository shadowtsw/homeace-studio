// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { Entry } from "@/types/entry";
import type { VersionLine } from "@/utils/versions/compareLines";

import { useVersionLines } from "../useVersionLines";

const automation = { entityId: "automation.licht", kind: "automation" } as Entry;

function linesOf(config: Record<string, unknown>): VersionLine[] {
  const pinia = createPinia();
  setActivePinia(pinia);
  const holder: { lines?: VersionLine[] } = {};
  const Reader = defineComponent({
    setup() {
      holder.lines = useVersionLines({ entry: ref(automation) }).linesFor(config);
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  mount(Reader, { global: { plugins: [pinia, i18n] } });

  return holder.lines ?? [];
}

const about = (config: Record<string, unknown>) =>
  linesOf(config)
    .filter((line) => line.section === "about")
    .map(({ title, text }) => `${title}: ${text}`);

describe("useVersionLines", () => {
  it("says the mode as the flow does", () => {
    expect(about({ alias: "Licht", description: "", mode: "single" })).toEqual([
      "Name: Licht",
      "Modus: Ignorieren",
    ]);
    expect(about({ mode: "queued" })).toEqual(["Modus: Einreihen"]);
    expect(about({ mode: "neu_in_ha" })).toEqual(["Modus: neu_in_ha"]);
  });
});
