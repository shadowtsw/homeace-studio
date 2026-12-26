import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { VALUE_PROBLEM } from "@/core/blueprints/form/formModel";
import de from "@/locales/de";

import { problemNote } from "../problemNote";

const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
const t = i18n.global.t as (key: string) => string;

// The note under a value that does not fit, for the filling in (`BlueprintFill.noteOf`) and an
// entry's values (`useValueTiles`): one source, so both warn the same way (counter-review 235, 11)
describe("problemNote", () => {
  it("every problem is a warning line with the triangle", () => {
    for (const code of Object.values(VALUE_PROBLEM)) {
      const note = problemNote(code, t);

      expect(note).toEqual({
        text: t(`blueprints.fill.problems.${code}`),
        isWarning: true,
        icon: "mdi-alert-outline",
      });
      expect(note.text).not.toContain("blueprints.fill");
    }
  });

  it("the CPU entity on the motion sensor tile: „passt nicht zu dem, was erwartet wird“", () => {
    expect(problemNote(VALUE_PROBLEM.wrongKind, t).text).toBe(
      "passt nicht zu dem, was erwartet wird",
    );
  });

  it("an unknown code says „wrong type“, still with the triangle", () => {
    expect(problemNote("somethingNew", t)).toEqual({
      text: "passt nicht zur Art des Werts",
      isWarning: true,
      icon: "mdi-alert-outline",
    });
  });
});
