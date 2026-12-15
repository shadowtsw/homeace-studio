// Copied from core/blueprints/import/readBlueprint.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  BLUEPRINT_DOMAIN,
  FIELD_KIND,
  INPUT_TAG,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  PLACE_KIND,
  type BlueprintDomain,
  type BlueprintInput,
  type BlueprintModel,
  type BlueprintSection,
  type FormulaPlace,
  type InputPlace,
} from "./blueprintFormat";
import { variablesIn } from "./formulas";
import { fieldOf, readSelector } from "./selectors";
import { SOURCE_URL_MAX_LENGTH, storedSourceUrl } from "./sourceUrl";
import { hasOwn, isInputRef, isRecord, isTemplate, own, plainText, walk, type Raw } from "./tree";
import { readVisible, type Visible } from "./visibility";

/** Keys that hold variables; an input bound there is read by formulas through the variable's name. */
const VARIABLE_KEYS = ["variables", "trigger_variables"];

/**
 * A blueprint as HomeAce works with it: its inputs (flat, with their section), where each sits in
 * the body, and which formulas read them through variables. Takes a tree the gate made (or one
 * HomeAce wrote itself); texts are cleaned again, so a tree from anywhere is safe to show.
 */
export function readBlueprint(tree: Raw): BlueprintModel {
  const header = isRecord(own(tree, "blueprint")) ? (own(tree, "blueprint") as Raw) : {};
  const domain: BlueprintDomain =
    own(header, "domain") === BLUEPRINT_DOMAIN.script
      ? BLUEPRINT_DOMAIN.script
      : BLUEPRINT_DOMAIN.automation;
  const { inputs, sections } = readInputs(own(header, "input"));
  const body: Raw = {};
  for (const key of Object.keys(tree)) if (key !== "blueprint") body[key] = tree[key];

  const places = placesIn(body, inputs);
  const formulas = formulasIn(body, places);
  const defined = new Set(inputs.map((input) => input.key));
  const placed = new Set(places.map((place) => place.input));
  const homeassistant = own(header, "homeassistant");

  return {
    domain,
    name: plainText({ text: own(header, "name"), maxLength: MAX_NAME_LENGTH }),
    description: plainText({
      text: own(header, "description"),
      maxLength: MAX_DESCRIPTION_LENGTH,
      isMultiline: true,
    }),
    author: plainText({ text: own(header, "author"), maxLength: MAX_NAME_LENGTH }),
    sourceUrl: sourceUrlOf(own(header, "source_url")),
    minVersion: plainText({
      text: isRecord(homeassistant) ? own(homeassistant, "min_version") : undefined,
      maxLength: 20,
    }),
    inputs,
    sections,
    body,
    places,
    formulas,
    unused: inputs.map((input) => input.key).filter((key) => !placed.has(key)),
    undefinedInputs: [...placed].filter((key) => !defined.has(key)),
  };
}

/**
 * The text's own `source_url` like every kept source link (`storedSourceUrl`): a pasted text or a
 * file brings it along, and HA keeps it in its file unless the import names a link. Only http(s),
 * without user, password, query and fragment; anything else (javascript:, file:) is dropped.
 */
function sourceUrlOf(value: unknown): string {
  // One character more than allowed: a longer link is dropped, not cut into another one
  const text = plainText({ text: value, maxLength: SOURCE_URL_MAX_LENGTH + 1 });
  return storedSourceUrl(text) ?? "";
}

function readInputs(raw: unknown): { inputs: BlueprintInput[]; sections: BlueprintSection[] } {
  const inputs: BlueprintInput[] = [];
  const sections: BlueprintSection[] = [];
  if (!isRecord(raw)) return { inputs, sections };

  for (const [key, definition] of Object.entries(raw)) {
    if (isRecord(definition) && hasOwn(definition, "input")) {
      const inner = own(definition, "input");
      const keys = isRecord(inner) ? Object.keys(inner) : [];
      sections.push({
        key,
        name: plainText({ text: own(definition, "name"), maxLength: MAX_NAME_LENGTH }),
        description: plainText({
          text: own(definition, "description"),
          maxLength: MAX_DESCRIPTION_LENGTH,
          isMultiline: true,
        }),
        icon: plainText({ text: own(definition, "icon"), maxLength: 100 }),
        collapsed: own(definition, "collapsed") === true,
        inputs: keys,
        ...visibleOf(definition),
      });
      for (const innerKey of keys)
        inputs.push(readInput(innerKey, own(inner as Raw, innerKey), key));
    } else {
      inputs.push(readInput(key, definition, null));
    }
  }
  return { inputs, sections };
}

function readInput(key: string, definition: unknown, section: string | null): BlueprintInput {
  const raw = isRecord(definition) ? definition : {};
  const selector = readSelector(own(raw, "selector")) ?? { kind: "", options: {} };
  const hasDefault = hasOwn(raw, "default");

  return {
    key,
    name: plainText({ text: own(raw, "name"), maxLength: MAX_NAME_LENGTH }) || key,
    description: plainText({
      text: own(raw, "description"),
      maxLength: MAX_DESCRIPTION_LENGTH,
      isMultiline: true,
    }),
    selector,
    field: fieldOf(selector),
    hasDefault,
    ...(hasDefault ? { default: structuredClone(own(raw, "default")) } : {}),
    section,
    ...visibleOf(raw),
  };
}

/** `visible` as written, when it fits HA's schema (the gate refused anything else before). */
function visibleOf(definition: Raw): { visible?: Visible } {
  if (!hasOwn(definition, "visible")) return {};
  const { visible } = readVisible(own(definition, "visible"), "");
  return visible === null ? {} : { visible };
}

function placesIn(body: Raw, inputs: BlueprintInput[]): InputPlace[] {
  const slots = new Set(
    inputs.filter((input) => input.field === FIELD_KIND.slot).map((input) => input.key),
  );
  const places: InputPlace[] = [];

  walk(body, (value, path) => {
    if (!isInputRef(value)) return;
    const input = value[INPUT_TAG];
    const variable = boundVariable(path);
    if (variable) {
      places.push({ input, path, kind: PLACE_KIND.variable, ...variable });
    } else {
      places.push({ input, path, kind: slots.has(input) ? PLACE_KIND.whole : PLACE_KIND.value });
    }
  });
  return places;
}

/** `variables.lux` or `actions.3.variables.lux` → the variable "lux". */
function boundVariable(path: string): { variable: string; isTriggerVariable?: true } | null {
  const parts = path.split(".");
  const key = parts.at(-2);
  const name = parts.at(-1);
  if (!key || !name || !VARIABLE_KEYS.includes(key)) return null;
  return key === "trigger_variables"
    ? { variable: name, isTriggerVariable: true }
    : { variable: name };
}

/** Templates that read inputs through their variables. */
function formulasIn(body: Raw, places: InputPlace[]): FormulaPlace[] {
  const inputOfVariable = new Map(
    places
      .filter((place) => place.kind === PLACE_KIND.variable && place.variable)
      .map((place) => [place.variable as string, place.input]),
  );
  if (inputOfVariable.size === 0) return [];

  const formulas: FormulaPlace[] = [];
  walk(body, (value, path) => {
    if (!isTemplate(value)) return;
    const inputs = variablesIn(value)
      .map((name) => inputOfVariable.get(name))
      .filter((input): input is string => input !== undefined);
    if (inputs.length > 0) formulas.push({ path, inputs: [...new Set(inputs)] });
  });
  return formulas;
}
