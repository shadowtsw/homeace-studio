import { describe, expect, it } from "vitest";

import es from "@/locales/es";

import { olderHaWord } from "../olderHaWords";

const FRIENDLY_NAME = "flow.attributes.friendly_name";

describe("olderHaWord", () => {
  it("our words are those of HA 2026.12: Spanish 'Nombre descriptivo'", () => {
    expect(es.flow.attributes.friendly_name).toBe("Nombre descriptivo");
  });

  it("gives the word an older HA still shows on its own page", () => {
    for (const haVersion of ["2026.11.3", "2025.8.0", "2026.11.0b2"]) {
      expect(olderHaWord({ language: "es", key: FRIENDLY_NAME, haVersion })).toBe("Nombre (alias)");
    }
  });

  it("keeps ours from the release that changed it on, in other languages and when HA's version is unknown", () => {
    for (const haVersion of ["2026.12.0", "2026.12.0b7", "2027.1.0"]) {
      expect(olderHaWord({ language: "es", key: FRIENDLY_NAME, haVersion })).toBeNull();
    }
    expect(olderHaWord({ language: "de", key: FRIENDLY_NAME, haVersion: "2026.11.3" })).toBeNull();
    expect(
      olderHaWord({ language: "es", key: "flow.attributes.icon", haVersion: "2026.11.3" }),
    ).toBeNull();
    expect(olderHaWord({ language: "es", key: FRIENDLY_NAME, haVersion: undefined })).toBeNull();
    expect(olderHaWord({ language: "es", key: FRIENDLY_NAME, haVersion: "kaputt" })).toBeNull();
  });
});
