import { describe, expect, it } from "vitest";

import type { Entry } from "@/types/entry";
import { entrySubtitle } from "@/utils/entries/entrySubtitle";

const t = (key: string): string =>
  ({ "kind.script": "Skript", "kind.automation": "Automation" })[key] ?? key;

describe("entrySubtitle", () => {
  it("names the kind and where", () => {
    const entry = { kind: "script", domain: "script", entityId: "script.a" } as Entry;

    expect(entrySubtitle({ entry, where: "Terrasse", t })).toBe("Skript · Terrasse");
  });

  it("leaves out an area it does not have", () => {
    const entry = { kind: "automation", domain: "automation", entityId: "automation.a" } as Entry;

    expect(entrySubtitle({ entry, where: null, t })).toBe("Automation");
  });
});
