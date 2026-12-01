import { describe, expect, it } from "vitest";

import { hasPunctuation } from "../sentence";

describe("hasPunctuation", () => {
  // Saved in Home Assistant 2025.8.0, 2026.11.3 and 2026.12.0b3: all three refuse these
  it.each([
    "mach licht an.",
    "ist licht an?",
    "bitte, licht an",
    "licht !an",
    "¿licht an",
    "licht an！",
    "licht; an",
  ])("finds it in %s", (sentence) => {
    expect(hasPunctuation(sentence)).toBe(true);
  });

  // At least one of them takes these, so HomeAce does not stand in the way
  it.each([
    "mach licht an",
    "licht [jetzt] (an|ein)",
    "licht in {area} an",
    "stelle 21.5 grad ein",
    "stelle 21,5 grad ein",
    "licht – an",
    "wie geht's",
    "öffne tür. bitte",
    "licht an ",
    "",
  ])("finds none in %s", (sentence) => {
    expect(hasPunctuation(sentence)).toBe(false);
  });

  it("knows letters of every language", () => {
    expect(hasPunctuation("включи свет, пожалуйста")).toBe(true);
    expect(hasPunctuation("включи 21,5")).toBe(false);
    expect(hasPunctuation("fenêtre à gauche, là")).toBe(true);
  });

  it("does not look inside the names of lists", () => {
    expect(hasPunctuation("licht in {area:name} an")).toBe(false);
  });
});
