// Copied from core/blueprints/import/blueprintFormat.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Blueprints and recipes (0.17): the shapes both sides share. A blueprint is HA's YAML template
 * with `!input` places; a recipe is HomeAce's own form of it, read from a blueprint or made from an
 * automation. There are no texts here: problems and hints are codes with values, and the frontend
 * says them in the user's language.
 *
 * Trees are plain JSON. An `!input name` of the YAML is the object `{ "!input": "name" }` here
 * (`inputRef.ts`); whoever parses YAML turns the tag into it, and `yamlWriter.ts` turns it back.
 */

import type { Visible } from "./visibility";

/** The key of an input place in a JSON tree: `{ "!input": "motion_sensor" }`. */
export const INPUT_TAG = "!input";

export type InputRef = { [INPUT_TAG]: string };

export const BLUEPRINT_DOMAIN = { automation: "automation", script: "script" } as const;
export type BlueprintDomain = (typeof BLUEPRINT_DOMAIN)[keyof typeof BLUEPRINT_DOMAIN];

/**
 * What kind of field an input needs, grouped from HA's selectors. `thing` picks something of the
 * home (entity, device, target, area …); `slot` is a place for own steps (action, condition,
 * trigger); `yaml` is everything else, edited as text.
 */
export const FIELD_KIND = {
  thing: "thing",
  number: "number",
  boolean: "boolean",
  text: "text",
  select: "select",
  time: "time",
  duration: "duration",
  color: "color",
  formula: "formula",
  slot: "slot",
  yaml: "yaml",
} as const;
export type FieldKind = (typeof FIELD_KIND)[keyof typeof FIELD_KIND];

/** One selector as the blueprint has it: `{ entity: { filter: … } }` → kind "entity". */
export type Selector = {
  /** HA's selector name ("entity", "number", …); "" when the input has none (HA: a text field). */
  kind: string;
  /** Its options as written (copied, plain JSON). */
  options: Record<string, unknown>;
};

/** One input of a blueprint, flat; sections only name where it sits. */
export type BlueprintInput = {
  key: string;
  /** The author's name and explanation: plain text, cleaned, never markup. */
  name: string;
  description: string;
  selector: Selector;
  field: FieldKind;
  /** Without a default HA needs a value: required. */
  hasDefault: boolean;
  default?: unknown;
  /** The key of its section, or null at the top. */
  section: string | null;
  /** Its own `visible` (HA 2026.11) as written; the section's comes on top (`visibility.ts`). */
  visible?: Visible;
};

export type BlueprintSection = {
  key: string;
  name: string;
  description: string;
  icon: string;
  collapsed: boolean;
  inputs: string[];
  /** `visible` of the whole section (HA 2026.11) as written. */
  visible?: Visible;
};

/** Where an input sits in the body. */
export const PLACE_KIND = {
  /** A value of a step (`entity_id: !input sensor`). */
  value: "value",
  /** A whole list or block (`actions: !input own_steps`): the place for own steps. */
  whole: "whole",
  /** Bound to a variable (`variables: { x: !input y }`); its uses are in `formulas`. */
  variable: "variable",
} as const;
export type PlaceKind = (typeof PLACE_KIND)[keyof typeof PLACE_KIND];

export type InputPlace = {
  input: string;
  /** Path in the body, the way the flow view names blocks (`actions.2.target.entity_id`). */
  path: string;
  kind: PlaceKind;
  /** For `variable`: the variable's name. */
  variable?: string;
  /** In `trigger_variables` (only fixed values there, HA 2026.12). */
  isTriggerVariable?: boolean;
};

/** A template that reads inputs through variables. */
export type FormulaPlace = {
  path: string;
  /** The inputs it reads (through their variables). */
  inputs: string[];
};

export type BlueprintModel = {
  domain: BlueprintDomain;
  name: string;
  description: string;
  author: string;
  sourceUrl: string;
  /** `homeassistant.min_version`, "" when not given. */
  minVersion: string;
  inputs: BlueprintInput[];
  sections: BlueprintSection[];
  /** The automation or script without `blueprint:`, inputs as `InputRef`. */
  body: Record<string, unknown>;
  places: InputPlace[];
  formulas: FormulaPlace[];
  /** Inputs that are defined but sit nowhere in the body (HA allows it). */
  unused: string[];
  /** Places of inputs that are not defined (HA refuses such a blueprint). */
  undefinedInputs: string[];
};

// ---- Gate (Türsteher) ---------------------------------------------------------------------------

/** Why the gate refuses a blueprint or what it found; `path` names where. */
export const GATE_PROBLEM = {
  /** Bigger than `MAX_BLUEPRINT_BYTES`. */
  tooLarge: "tooLarge",
  /** Not a mapping with `blueprint:` at the top. */
  notBlueprint: "notBlueprint",
  /** `blueprint.domain` is not automation or script (templates are not supported). */
  unsupportedDomain: "unsupportedDomain",
  /** A key the schema does not know, in the header, a section, an input or at the top. */
  unknownKey: "unknownKey",
  /** A value of the wrong type (`name` not a text, `input` not a mapping, …). */
  wrongType: "wrongType",
  /** An input name that is empty, too long or has characters HA does not take. */
  badInputName: "badInputName",
  /** An input defined twice (in two sections). */
  duplicateInput: "duplicateInput",
  /**
   * A `visible` of an input or section that does not fit HA's schema (params: reason, a
   * `VISIBLE_PROBLEM` code).
   */
  badVisible: "badVisible",
  /** An `!input` that names no defined input. */
  undefinedInput: "undefinedInput",
  /** A selector with more than one kind, or not a mapping. */
  badSelector: "badSelector",
  /** Too deep, too many values or a text too long. */
  limit: "limit",
  /** A key like `__proto__` or `constructor`. */
  forbiddenKey: "forbiddenKey",
  /** An object with `!input` and other keys, or `!input` without a text. */
  badInputTag: "badInputTag",
  // Found by the YAML reader in the backend, before there is a tree (params: line, column)
  /**
   * Not readable as YAML, or more than one document; from the gate, a text or key HA could read
   * but not write again (a lone surrogate).
   */
  unreadable: "unreadable",
  /** A YAML tag other than `!input`, or a `%TAG` directive. */
  forbiddenTag: "forbiddenTag",
  /** The same key twice in one mapping. */
  duplicateKey: "duplicateKey",
  /**
   * A key that is no text for HA (`1`, `on`) and cannot be written again the way it stands there, or
   * one beside the same key as a text (`1` and `"1"`).
   */
  keyNotText: "keyNotText",
  /** More anchors and aliases (`&a`, `*a`) than a blueprint needs. */
  tooManyAliases: "tooManyAliases",
  /** Reading and checking took longer than the time limit, or more memory than allowed. */
  timeout: "timeout",
} as const;
export type GateProblemCode = (typeof GATE_PROBLEM)[keyof typeof GATE_PROBLEM];

export type GateProblem = {
  code: GateProblemCode;
  /** Dotted path (`blueprint.input.motion.selector`). */
  path: string;
  params?: Record<string, string | number>;
};

export type GateResult =
  | { isOk: true; blueprint: BlueprintModel; text: GateTexts }
  | { isOk: false; problems: GateProblem[] };

/** What the preview shows next to the flow ("Was sie tut"), as plain text. */
export type GateTexts = {
  name: string;
  description: string;
  author: string;
  /** Only when names or descriptions lost a part between `<` and `>` (core `cutTextsOf`). */
  cut?: CutTexts;
};

/** How many texts lost a part between `<` and `>`, and the first one before and after. */
export type CutTexts = { count: number; before: string; after: string };

/** Size of a blueprint file; the largest of 626 real ones has 701 KB. */
export const MAX_BLUEPRINT_BYTES = 1_048_576;
/** Nesting of the tree. */
export const MAX_TREE_DEPTH = 60;
/**
 * Values in the whole tree (after anchors are written out). Of 178 real blueprints measured on
 * 08.12.2026 the largest has 11 442 (checked in 0.36 s), the most with anchors written out about
 * 30 000; 50 000 take the check about 1.5 s, where 200 000 ran into its time limit.
 */
export const MAX_TREE_NODES = 50_000;
/** Lines of a blueprint text; the longest real one has 11 135, and empty lines are slow to read too. */
export const MAX_LINES = 40_000;
/** Length of one text value (templates included). */
export const MAX_TEXT_LENGTH = 100_000;
/** Inputs of one blueprint; the largest real one has about 140. */
export const MAX_INPUTS = 500;
/** Length of a shown name and of a shown description. */
export const MAX_NAME_LENGTH = 200;
export const MAX_DESCRIPTION_LENGTH = 20_000;

/** The top keys an automation or script blueprint may have besides `blueprint`. */
export const BODY_KEYS: Record<BlueprintDomain, readonly string[]> = {
  automation: [
    "alias",
    "description",
    "mode",
    "max",
    "max_exceeded",
    "variables",
    "trigger_variables",
    "trigger",
    "triggers",
    "condition",
    "conditions",
    "action",
    "actions",
    "trace",
    "initial_state",
  ],
  script: [
    "alias",
    "description",
    "icon",
    "mode",
    "max",
    "max_exceeded",
    "variables",
    "fields",
    "sequence",
    "trace",
  ],
};

export const HEADER_KEYS = [
  "name",
  "description",
  "domain",
  "author",
  "source_url",
  "homeassistant",
  "input",
] as const;
export const INPUT_KEYS = ["name", "description", "default", "selector", "visible"] as const;
export const SECTION_KEYS = [
  "name",
  "description",
  "icon",
  "collapsed",
  "visible",
  "input",
] as const;
export const HOMEASSISTANT_KEYS = ["min_version"] as const;
