import type { HelperType } from "./helpers";

/** A section of the settings tab, its heading under helperSettings.sections. */
export type HelperSection =
  "range" | "display" | "length" | "input" | "dateTime" | "counting" | "behavior" | "run";

/** One field of a helper's settings (`HelperSettingsFields`). */
export type HelperField = {
  key: string;
  section: HelperSection;
  /** Key under helper.fields in the locale files. */
  label: string;
  /** "duration": the fields of the flow, one per part (0.17.3, Fund 76), never "hh:mm:ss" as text. */
  kind: "number" | "text" | "choice" | "toggle" | "duration";
  choices?: string[];
  step?: number;
  placeholder?: string;
};

/** Which inputs each helper type needs; mirrors backend/src/helpers/helper-payload.ts. */
export const HELPER_FIELDS: Record<HelperType, HelperField[]> = {
  input_boolean: [],
  input_button: [],
  input_number: [
    { key: "min", section: "range", label: "min", kind: "number" },
    { key: "max", section: "range", label: "max", kind: "number" },
    { key: "step", section: "range", label: "step", kind: "number" },
    { key: "unitOfMeasurement", section: "display", label: "unit", kind: "text", placeholder: "%" },
    { key: "mode", section: "display", label: "mode", kind: "choice", choices: ["slider", "box"] },
  ],
  input_text: [
    { key: "min", section: "length", label: "textMin", kind: "number", step: 1 },
    { key: "max", section: "length", label: "textMax", kind: "number", step: 1 },
    {
      key: "mode",
      section: "input",
      label: "textMode",
      kind: "choice",
      choices: ["text", "password"],
    },
    { key: "pattern", section: "input", label: "pattern", kind: "text" },
  ],
  input_select: [],
  input_datetime: [
    { key: "hasDate", section: "dateTime", label: "hasDate", kind: "toggle" },
    { key: "hasTime", section: "dateTime", label: "hasTime", kind: "toggle" },
  ],
  counter: [
    { key: "initial", section: "counting", label: "initial", kind: "number", step: 1 },
    { key: "step", section: "counting", label: "step", kind: "number", step: 1 },
    { key: "minimum", section: "counting", label: "minimum", kind: "number", step: 1 },
    { key: "maximum", section: "counting", label: "maximum", kind: "number", step: 1 },
    { key: "restore", section: "behavior", label: "restore", kind: "toggle" },
  ],
  timer: [
    { key: "duration", section: "run", label: "duration", kind: "duration" },
    { key: "restore", section: "run", label: "timerRestore", kind: "toggle" },
  ],
  // The week editor instead of fields (components/helpers/schedules)
  schedule: [],
};
