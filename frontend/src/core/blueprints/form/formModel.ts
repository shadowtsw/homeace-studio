// Copied from core/blueprints/form/formModel.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  FIELD_KIND,
  type BlueprintSection,
  type FieldKind,
  type Selector,
} from "../import/blueprintFormat";
import {
  deviceFits,
  entityFits,
  isEmptyFor,
  isMultiple,
  readThingFilter,
  withoutEmptyValues,
  type DeviceFacts,
  type EntityFacts,
  type ThingFilter,
} from "../import/selectors";
import { isRecord, isTemplate, own, type Raw } from "../import/tree";
import { hiddenInputs, visibilityInputs, type Visible } from "../import/visibility";
import { isReadableDuration } from "./durationValue";

/**
 * The form of a blueprint (scene A3 "Ausfüllen", A4 "Werte ändern") as a pure function: which group
 * each input goes to, and what is wrong with each value. HA takes almost anything when it creates an
 * automation from a blueprint (probe8: a lamp as motion sensor, an entity that does not exist, a
 * number out of range, an unknown input), so HomeAce checks itself: what is missing blocks, what is
 * wrong warns. The frontend says the codes in the user's language.
 */

/** The three groups of the dummy (version 74): need · can connect · settings. */
export const FORM_GROUP = {
  /** "Das brauchst du": inputs without a default. */
  need: "need",
  /** "Kannst du anschließen": optional things and places for own steps. */
  plug: "plug",
  /** "Einstellungen": the other optional values. */
  settings: "settings",
} as const;
export type FormGroup = (typeof FORM_GROUP)[keyof typeof FORM_GROUP];

/** Over this many inputs the settings follow the author's sections, folded (dummy rule). */
export const SECTIONS_FROM = 12;
/** Up to this many, "Kannst du anschließen" starts open. */
export const PLUG_OPEN_UP_TO = 6;

export const FIELD_STATE = {
  /** Required and no value: creating is blocked. */
  missing: "missing",
  /** A value that does not fit: a warning, creating stays possible. */
  wrong: "wrong",
  ok: "ok",
  /** Optional, nothing set: the default applies. */
  byDefault: "byDefault",
  /**
   * Hidden by `visible` with these values (HA 2026.11): not shown, never missing, and HA runs it
   * with its default whatever value it has.
   */
  hidden: "hidden",
} as const;
export type FieldState = (typeof FIELD_STATE)[keyof typeof FIELD_STATE];

export const VALUE_PROBLEM = {
  /** The entity, device or area is not in the home. */
  notInHome: "notInHome",
  /** The entity or device does not fit the filter (a lamp where a motion sensor belongs). */
  wrongKind: "wrongKind",
  /** Several values where the field takes one. */
  notMultiple: "notMultiple",
  /** Below `min` or above `max`. */
  outOfRange: "outOfRange",
  /** Not one of the options of a select. */
  notAnOption: "notAnOption",
  /** The wrong type (text for a number, …). */
  wrongType: "wrongType",
  /** A duration HA cannot read ("5 min"); HA refuses the entry with it, so it blocks. */
  notADuration: "notADuration",
} as const;
export type ValueProblemCode = (typeof VALUE_PROBLEM)[keyof typeof VALUE_PROBLEM];

export type ValueProblem = { code: ValueProblemCode; params?: Record<string, string | number> };

/** What the value is made of. */
export const VALUE_KIND = {
  empty: "empty",
  fixed: "fixed",
  formula: "formula",
  helper: "helper",
} as const;
export type ValueKind = (typeof VALUE_KIND)[keyof typeof VALUE_KIND];

/** An input as the form needs it; a recipe's ingredient and a blueprint's input both fit. */
export type FormInput = {
  key: string;
  selector: Selector;
  field: FieldKind;
  /** Required: no default. */
  isRequired: boolean;
  section: string | null;
  /** For `visible`: the default HA compares with when no value is given. */
  default?: unknown;
  visible?: Visible;
};

export type FormField = {
  key: string;
  group: FormGroup;
  field: FieldKind;
  state: FieldState;
  valueKind: ValueKind;
  problems: ValueProblem[];
  isMultiple: boolean;
};

export type FormSection = { key: string | null; fields: string[] };

export type FormModel = {
  fields: FormField[];
  need: string[];
  plug: string[];
  /** One section without a key when the blueprint is small; the author's sections otherwise. */
  settings: FormSection[];
  isPlugOpen: boolean;
  /** Settings folded and with a search on top. */
  isLarge: boolean;
  /** Nothing missing. */
  canCreate: boolean;
  missing: string[];
  /** Values HA refuses (a duration it cannot read): the entry cannot be saved with them. */
  blocked: string[];
  wrong: string[];
  /** Hidden by `visible`; left out of need, plug and settings. */
  hidden: string[];
};

/** The home as far as checking values needs it. */
export type HomeFacts = {
  entities: EntityFacts[];
  devices: DeviceFacts[];
  areaIds: string[];
};

/**
 * The form for a blueprint's inputs and the values so far: per input its field, its state
 * (missing, by default, wrong, ok, hidden), the problems with its value, and the groups the form
 * shows (what must be filled in, what can be plugged in, the settings). The one rule for the
 * dialog, the check before saving and the app's fill-in form.
 *
 * @param options.inputs - The blueprint's inputs, as the form needs them (`formInputsOf`).
 * @param options.sections - The author's sections, for their `visible` and the settings groups.
 * @param options.values - What is filled in so far, by input key; empty values count as none.
 * @param options.home - What HA has, to check entities, devices and areas against.
 * @returns A new model; nothing is changed in the arguments.
 */
export function buildForm({
  inputs,
  sections,
  values,
  home,
  isVisibleApplied = true,
}: {
  inputs: FormInput[];
  sections: BlueprintSection[];
  values: Raw;
  home: HomeFacts;
  /**
   * Hide inputs by `visible` like HA while filling in and changing values; false where the whole
   * recipe is shown (looking, editing an own blueprint).
   */
  isVisibleApplied?: boolean;
}): FormModel {
  const check = createChecker(home);
  const hidden = isVisibleApplied ? hiddenOf(inputs, sections, values) : new Set<string>();
  const fields = inputs.map((input): FormField => {
    const group = groupOf(input);
    const value = own(values, input.key);
    const hasValue = !isEmptyFor({ selector: input.selector, value });
    const valueKind = hasValue ? kindOf(input, value) : VALUE_KIND.empty;
    let problems: ValueProblem[] = [];
    if (valueKind === VALUE_KIND.fixed) problems = check(input, value);
    else if (valueKind === VALUE_KIND.helper) problems = checkHelper(home, value as string);
    const state = fieldStateOf({
      isHidden: hidden.has(input.key),
      hasValue,
      isRequired: input.isRequired,
      hasProblems: problems.length > 0,
    });

    return {
      key: input.key,
      group,
      field: input.field,
      state,
      valueKind,
      problems,
      isMultiple: isMultiple(input.selector),
    };
  });

  const keysOf = (group: FormGroup) =>
    fields
      .filter((field) => field.group === group && !hidden.has(field.key))
      .map((field) => field.key);
  const plug = keysOf(FORM_GROUP.plug);
  const isLarge = inputs.length > SECTIONS_FROM;

  const blocked = fields
    .filter((field) => field.problems.some((item) => item.code === VALUE_PROBLEM.notADuration))
    .map((field) => field.key);

  return {
    fields,
    need: keysOf(FORM_GROUP.need),
    plug,
    settings: settingsSections(
      inputs.filter((input) => !hidden.has(input.key)),
      sections,
      isLarge,
    ),
    isPlugOpen: plug.length <= PLUG_OPEN_UP_TO,
    isLarge,
    canCreate: blocked.length === 0 && fields.every((field) => field.state !== FIELD_STATE.missing),
    blocked,
    missing: fields
      .filter((field) => field.state === FIELD_STATE.missing)
      .map((field) => field.key),
    wrong: fields.filter((field) => field.state === FIELD_STATE.wrong).map((field) => field.key),
    hidden: [...hidden],
  };
}

/** HA's hidden inputs for the values as HomeAce stores them (empty ones left out). */
function hiddenOf(inputs: FormInput[], sections: BlueprintSection[], values: Raw): Set<string> {
  const withVisible = visibilityInputs({
    inputs: inputs.map((input) => ({
      key: input.key,
      section: input.section,
      hasDefault: !input.isRequired,
      ...(input.isRequired ? {} : { default: input.default }),
      ...(input.visible !== undefined ? { visible: input.visible } : {}),
    })),
    sections,
  });
  return hiddenInputs({ inputs: withVisible, values: withoutEmptyValues({ values, inputs }) });
}

function groupOf(input: FormInput): FormGroup {
  if (input.isRequired) return FORM_GROUP.need;
  if (input.field === FIELD_KIND.thing || input.field === FIELD_KIND.slot) return FORM_GROUP.plug;
  return FORM_GROUP.settings;
}

function settingsSections(
  inputs: FormInput[],
  sections: BlueprintSection[],
  isLarge: boolean,
): FormSection[] {
  const settings = inputs.filter((input) => groupOf(input) === FORM_GROUP.settings);
  if (!isLarge || sections.length === 0)
    return settings.length > 0 ? [{ key: null, fields: settings.map((input) => input.key) }] : [];

  const result: FormSection[] = [];
  const outside = settings.filter((input) => input.section === null).map((input) => input.key);
  if (outside.length > 0) result.push({ key: null, fields: outside });
  for (const section of sections) {
    const fields = settings
      .filter((input) => input.section === section.key)
      .map((input) => input.key);
    if (fields.length > 0) result.push({ key: section.key, fields });
  }
  return result;
}

const HELPER_ENTITY =
  /^(input_number|input_datetime|input_text|input_select|input_boolean|number|select|text|sensor)\.[a-z0-9_]+$/;

/** Fields whose value may be a helper entity ID in place of the value itself. */
const HELPER_FIELDS: ReadonlySet<FieldKind> = new Set([
  FIELD_KIND.number,
  FIELD_KIND.time,
  FIELD_KIND.text,
  FIELD_KIND.select,
]);

/** Hidden wins; then no value is missing (required) or by default; then wrong or ok. */
function fieldStateOf({
  isHidden,
  hasValue,
  isRequired,
  hasProblems,
}: {
  isHidden: boolean;
  hasValue: boolean;
  isRequired: boolean;
  hasProblems: boolean;
}): FieldState {
  if (isHidden) return FIELD_STATE.hidden;
  if (!hasValue) return isRequired ? FIELD_STATE.missing : FIELD_STATE.byDefault;
  return hasProblems ? FIELD_STATE.wrong : FIELD_STATE.ok;
}

function kindOf(input: FormInput, value: unknown): ValueKind {
  if (isTemplate(value)) return VALUE_KIND.formula;
  const isHelper =
    typeof value === "string" && HELPER_FIELDS.has(input.field) && HELPER_ENTITY.test(value);
  return isHelper ? VALUE_KIND.helper : VALUE_KIND.fixed;
}

function createChecker(home: HomeFacts) {
  const entities = new Map(home.entities.map((entity) => [entity.entityId, entity]));
  const devices = new Map(home.devices.map((device) => [device.id, device]));
  const areas = new Set(home.areaIds);

  return function check(input: FormInput, value: unknown): ValueProblem[] {
    const { selector } = input;
    const list = Array.isArray(value) ? value : [value];
    // A place takes a list of steps, a YAML field any shape: neither is "several where one goes"
    const takesList =
      isMultiple(selector) || input.field === FIELD_KIND.slot || input.field === FIELD_KIND.yaml;
    const problems: ValueProblem[] =
      Array.isArray(value) && !takesList ? [{ code: VALUE_PROBLEM.notMultiple }] : [];
    const filter = () => readThingFilter(selector);

    switch (selector.kind) {
      case "entity":
        return [...problems, ...checkEntities(list, filter())];
      case "device":
        return [...problems, ...checkDevices(list, filter())];
      case "area":
        return [...problems, ...checkAreas(list)];
      case "target":
        return [...problems, ...checkTarget(value, filter())];
      case "number":
        return [...problems, ...list.flatMap((item) => checkNumber(item, selector.options))];
      case "boolean":
        return typeof value === "boolean"
          ? problems
          : [...problems, { code: VALUE_PROBLEM.wrongType }];
      case "select":
        return [...problems, ...list.flatMap((item) => checkOption(item, selector.options))];
      case "duration":
        return isReadableDuration(value)
          ? problems
          : [...problems, { code: VALUE_PROBLEM.notADuration }];
      default:
        return problems;
    }
  };

  function checkEntities(ids: unknown[], filter: ThingFilter): ValueProblem[] {
    return ids.flatMap((id): ValueProblem[] => {
      const entity = typeof id === "string" ? entities.get(id) : undefined;
      if (!entity) return [{ code: VALUE_PROBLEM.notInHome, params: { value: shown(id) } }];
      if (entityFits(entity, filter)) return [];
      return [{ code: VALUE_PROBLEM.wrongKind, params: { value: entity.entityId } }];
    });
  }

  function checkDevices(ids: unknown[], filter: ThingFilter): ValueProblem[] {
    return ids.flatMap((id): ValueProblem[] => {
      const device = typeof id === "string" ? devices.get(id) : undefined;
      if (!device) return [{ code: VALUE_PROBLEM.notInHome, params: { value: shown(id) } }];
      return deviceFits(device, filter) ? [] : [{ code: VALUE_PROBLEM.wrongKind }];
    });
  }

  function checkAreas(ids: unknown[]): ValueProblem[] {
    return ids
      .filter((id) => typeof id !== "string" || !areas.has(id))
      .map((id): ValueProblem => ({ code: VALUE_PROBLEM.notInHome, params: { value: shown(id) } }));
  }

  /** A target: its entities and devices must fit the filter, its areas must exist. */
  function checkTarget(value: unknown, filter: ThingFilter): ValueProblem[] {
    if (!isRecord(value)) return [{ code: VALUE_PROBLEM.wrongType }];
    const ids = (key: string): unknown[] => {
      const raw = own(value, key) ?? [];
      return Array.isArray(raw) ? raw : [raw];
    };
    return [
      ...checkEntities(ids("entity_id"), filter),
      ...checkDevices(ids("device_id"), filter),
      ...checkAreas(ids("area_id")),
    ];
  }
}

/** A value for a problem text: plain and short; a value that is no text is named by its type. */
function shown(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 120) : typeof value;
}

/** A number as it is, a text read as one, anything else NaN. */
function numberOf(value: unknown): number {
  if (typeof value === "number") return value;
  return typeof value === "string" ? Number(value) : Number.NaN;
}

function checkNumber(value: unknown, options: Raw): ValueProblem[] {
  const number = numberOf(value);
  if (!Number.isFinite(number)) return [{ code: VALUE_PROBLEM.wrongType }];
  const min = own(options, "min");
  const max = own(options, "max");
  const isBelow = typeof min === "number" && number < min;
  const isAbove = typeof max === "number" && number > max;
  if (!isBelow && !isAbove) return [];
  const params: Record<string, number> = {};
  if (typeof min === "number") params.min = min;
  if (typeof max === "number") params.max = max;
  return [{ code: VALUE_PROBLEM.outOfRange, params }];
}

function checkOption(value: unknown, options: Raw): ValueProblem[] {
  if (own(options, "custom_value") === true) return [];
  const allowed = optionValues(own(options, "options"));
  return typeof value === "string" && allowed.includes(value)
    ? []
    : [{ code: VALUE_PROBLEM.notAnOption }];
}

function checkHelper(home: HomeFacts, entityId: string): ValueProblem[] {
  const isThere = home.entities.some((entity) => entity.entityId === entityId);
  return isThere ? [] : [{ code: VALUE_PROBLEM.notInHome, params: { value: entityId } }];
}

/** The values of a select: `["a", "b"]` or `[{ value, label }]`. */
export function optionValues(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  return (options as unknown[])
    .map((option) => (isRecord(option) ? own(option, "value") : option))
    .filter((value): value is string => typeof value === "string");
}
