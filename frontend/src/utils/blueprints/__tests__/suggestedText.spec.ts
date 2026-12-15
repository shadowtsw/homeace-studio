import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import { suggestedText } from "../suggestedText";

const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
const t = i18n.global.t as (key: string, values?: Record<string, unknown>) => string;

const areas = [{ areaId: "kitchen", name: "Küche" }];

describe("suggestedText", () => {
  it("names the whole home when no area is chosen", () => {
    expect(suggestedText({ areaId: null, areas, t })).toBe(
      "Vorschlag: das einzige Passende im Zuhause",
    );
  });

  it("names the chosen area", () => {
    expect(suggestedText({ areaId: "kitchen", areas, t })).toBe(
      "Vorschlag: das einzige Passende in „Küche“",
    );
  });

  it("an area that is gone counts as none", () => {
    expect(suggestedText({ areaId: "attic", areas, t })).toBe(
      "Vorschlag: das einzige Passende im Zuhause",
    );
  });
});
