import { describe, expect, it } from "vitest";

import { GROUP_KINDS } from "@/constants/groupHelpers";
import { HELPER_TYPES } from "@/constants/helpers";
import de from "@/locales/de";
import en from "@/locales/en";
import es from "@/locales/es";
import fr from "@/locales/fr";
import ru from "@/locales/ru";

import { helperTypeKey } from "../helperType";

const LOCALES = { de, en, es, fr, ru };
/** The word a key leads to in one locale, or undefined. */
const wordOf = (messages: object, key: string): unknown =>
  key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)?.[part], messages);

describe("helperTypeKey: the helper's kind in the list's second line", () => {
  it.each(HELPER_TYPES)("a %s helper says its type", (domain) => {
    expect(helperTypeKey({ kind: "helper", domain })).toBe(`helper.types.${domain}`);
  });

  it.each(GROUP_KINDS)("a %s group says its kind", (domain) => {
    expect(helperTypeKey({ kind: "helper", domain, isGroupHelper: true })).toBe(
      `group.kinds.${domain}`,
    );
  });

  it("names the words HomeAce has, e.g. „Zahl“ and „Leuchten-Gruppe“", () => {
    expect(wordOf(de, helperTypeKey({ kind: "helper", domain: "input_number" })!)).toBe("Zahl");
    expect(
      wordOf(de, helperTypeKey({ kind: "helper", domain: "light", isGroupHelper: true })!),
    ).toBe("Leuchten-Gruppe");
  });

  it("every key has a word in all five languages", () => {
    const keys = [
      ...HELPER_TYPES.map((domain) => helperTypeKey({ kind: "helper", domain })),
      ...GROUP_KINDS.map((domain) =>
        helperTypeKey({ kind: "helper", domain, isGroupHelper: true }),
      ),
    ];
    for (const [locale, messages] of Object.entries(LOCALES))
      for (const key of keys)
        expect(typeof wordOf(messages, key!), `${locale}: ${key}`).toBe("string");
  });

  it("names 'Schalter als …' helpers by their kind, in every language", () => {
    const switchAs = { switchId: "switch.steckdose", invert: false };
    const keys = ["light", "cover", "fan", "lock", "siren", "valve"].map((domain) =>
      helperTypeKey({ kind: "helper", domain, switchAs }),
    );

    expect(keys[0]).toBe("switchAs.types.light");
    for (const [locale, messages] of Object.entries(LOCALES))
      for (const key of keys)
        expect(typeof wordOf(messages, key!), `${locale}: ${key}`).toBe("string");
    expect(helperTypeKey({ kind: "helper", domain: "climate", switchAs })).toBeNull();
  });

  it("a template helper says „Template“, in all five languages", () => {
    const key = helperTypeKey({ kind: "helper", domain: "sensor", isTemplateHelper: true });

    expect(wordOf(de, key!)).toBe("Template");
    for (const messages of Object.values(LOCALES))
      expect(typeof wordOf(messages, key!)).toBe("string");
  });

  it("other helpers, a light that is no group helper, and other kinds stay without one", () => {
    expect(helperTypeKey({ kind: "helper", domain: "template" })).toBeNull();
    expect(helperTypeKey({ kind: "helper", domain: "group", isGroupHelper: true })).toBeNull();
    expect(helperTypeKey({ kind: "helper", domain: "light" })).toBeNull();
    expect(helperTypeKey({ kind: "automation", domain: "automation" })).toBeNull();
  });
});
