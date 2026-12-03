/**
 * HA's form of a group helper (the options dialog of a config entry of the integration `group`), read
 * and filled in safely. HA takes almost anything there (unknown members, other kinds' fields, "yes"
 * for true), so every value is built here from a fixed list, never passed through.
 */

/** One field of HA's form, as `data_schema` describes it. */
export type GroupFormField = {
  name: string;
  required: boolean;
  default?: unknown;
  /** What HA has stored, in the options dialog. */
  suggested?: unknown;
  selector: Record<string, unknown>;
};

/** The form of one group: its kind (HA's `step_id`, e.g. "light") and its fields. */
export type GroupForm = { kind: string; fields: GroupFormField[] };

/** A group's settings as HomeAce Studio shows and changes them. */
export type GroupSettings = {
  /** Entity IDs in their order; also those HA no longer has, as long as they are stored. */
  members: string[];
  hideMembers: boolean;
  /** Binary sensor, light, switch: on only when all members are on. */
  all?: boolean;
  /** Sensor: how the values are combined ("sum", "mean", …). */
  type?: string;
  /** Sensor: leave values out that are no number. */
  ignoreNonNumeric?: boolean;
};

export type GroupSettingsReason =
  /** Not a value of this kind: no list, no entity ID, no true or false, no kind of sum HA offers. */
  | "format"
  /** A member of another kind than the group. */
  | "kind"
  /** A new member HA does not have. */
  | "missing"
  /** More members than HomeAce Studio sends at once. */
  | "tooMany"
  /** A field HA requires that HomeAce Studio cannot fill. */
  | "onlyInHa";

/** A setting HomeAce Studio does not send to HA, and why. */
export class GroupSettingsError extends Error {
  readonly field: string;
  readonly reason: GroupSettingsReason;
  readonly value?: string;

  constructor({
    field,
    reason,
    value,
  }: {
    field: string;
    reason: GroupSettingsReason;
    value?: string;
  }) {
    super(`${field}: ${reason}${value === undefined ? "" : ` (${value})`}`);
    this.field = field;
    this.reason = reason;
    this.value = value;
  }
}

/** More than a group ever needs; HA itself takes thousands. */
export const MAX_GROUP_MEMBERS = 500;
/** "domain.object_id" as HA writes entity IDs (lower case). */
const ENTITY_ID_PATTERN = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const DOMAIN_SEPARATOR = ".";
/** From this version on a missing "ignore non-numeric" means no; before, yes. */
const IGNORE_DEFAULT_CHANGED = { year: 2026, month: 12 };

/** HA's field names, and the setting each is built from. */
const KNOWN_FIELDS = {
  entities: "members",
  hide_members: "hideMembers",
  all: "all",
  type: "type",
  ignore_non_numeric: "ignoreNonNumeric",
} as const;

type KnownField = keyof typeof KNOWN_FIELDS;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isKnown = (name: string): name is KnownField => Object.hasOwn(KNOWN_FIELDS, name);

/**
 * The form of a step of HA's dialog.
 *
 * @throws Error when the answer is no form with a kind and a list of fields.
 */
export function readGroupForm(step: unknown): GroupForm {
  if (!isRecord(step) || step.type !== "form" || typeof step.step_id !== "string") {
    throw new Error("HA did not answer with a form");
  }
  if (!Array.isArray(step.data_schema)) throw new Error("HA's form has no fields");

  const fields = step.data_schema.filter(isRecord).flatMap((item): GroupFormField[] => {
    if (typeof item.name !== "string") return [];

    const description = isRecord(item.description) ? item.description : {};
    const field: GroupFormField = {
      name: item.name,
      required: item.required === true,
      selector: isRecord(item.selector) ? item.selector : {},
    };
    if ("default" in item) field.default = item.default;
    if ("suggested_value" in description) field.suggested = description.suggested_value;

    return [field];
  });

  return { kind: step.step_id, fields };
}

/** The value HA uses for a field now: what it stored, else its default. */
const currentOf = (field: GroupFormField): unknown => field.suggested ?? field.default;

function isBeforeIgnoreChange(haVersion: string): boolean {
  const [year = 0, month = 0] = haVersion.split(DOMAIN_SEPARATOR).map((part) => parseInt(part, 10));

  return (
    year < IGNORE_DEFAULT_CHANGED.year ||
    (year === IGNORE_DEFAULT_CHANGED.year && month < IGNORE_DEFAULT_CHANGED.month)
  );
}

export type GroupSettingsOfOptions = {
  form: GroupForm;
  /** HA's version: a missing "ignore non-numeric" means yes before 2026.12. */
  haVersion: string;
};

/** The settings as HA has them stored, read from its options form. */
export function groupSettingsOf({ form, haVersion }: GroupSettingsOfOptions): GroupSettings {
  const field = (name: KnownField): GroupFormField | undefined =>
    form.fields.find((item) => item.name === name);
  const members = field("entities")?.suggested;
  const settings: GroupSettings = {
    members: Array.isArray(members) ? members.filter((item) => typeof item === "string") : [],
    hideMembers:
      currentOf(field("hide_members") ?? { name: "", required: false, selector: {} }) === true,
  };
  const all = field("all");
  const type = field("type");
  const ignore = field("ignore_non_numeric");

  if (all) settings.all = currentOf(all) === true;
  if (type && typeof currentOf(type) === "string") settings.type = currentOf(type) as string;
  if (ignore) {
    settings.ignoreNonNumeric =
      typeof ignore.suggested === "boolean" ? ignore.suggested : isBeforeIgnoreChange(haVersion);
  }

  return settings;
}

/** The kinds of entities a group of this form takes as members, from HA's own selector. */
export function memberDomainsOf(form: GroupForm): string[] {
  const selector = form.fields.find((field) => field.name === "entities")?.selector.entity;
  const domains = isRecord(selector) ? selector.domain : undefined;

  if (Array.isArray(domains)) return domains.filter((item) => typeof item === "string");

  return typeof domains === "string" ? [domains] : [];
}

/** The types of a sensor group HA offers in this form, in its order; none for other kinds. */
export function sensorTypesOf(form: GroupForm): string[] {
  const field = form.fields.find((item) => item.name === "type");

  return field ? optionsOf(field) : [];
}

/** The kinds of sum HA offers in this form. */
function optionsOf(field: GroupFormField): string[] {
  const select = field.selector.select;
  const options = isRecord(select) && Array.isArray(select.options) ? select.options : [];

  return options.flatMap((option): string[] => {
    if (typeof option === "string") return [option];
    return isRecord(option) && typeof option.value === "string" ? [option.value] : [];
  });
}

export type BuildGroupOptionsOptions = {
  form: GroupForm;
  /** The settings to save; fields left out keep what HA has. */
  settings: Record<string, unknown>;
  /** Whether HA has this entity (a state or a registry entry). */
  exists: (entityId: string) => boolean;
};

function membersOf({
  value,
  form,
  exists,
}: {
  value: unknown;
  form: GroupForm;
  exists: (entityId: string) => boolean;
}): string[] {
  if (!Array.isArray(value)) throw new GroupSettingsError({ field: "members", reason: "format" });
  if (value.length > MAX_GROUP_MEMBERS) {
    throw new GroupSettingsError({ field: "members", reason: "tooMany" });
  }

  const stored = form.fields.find((field) => field.name === "entities")?.suggested;
  const before = new Set(Array.isArray(stored) ? stored : []);
  const domains = memberDomainsOf(form);
  const unique: string[] = [];

  for (const member of value) {
    if (typeof member !== "string")
      throw new GroupSettingsError({ field: "members", reason: "format" });
    if (unique.includes(member)) continue;
    // HA had taken it (also a registry ID, or one that is gone): it stays as it is
    if (before.has(member)) {
      unique.push(member);
      continue;
    }

    const fail = (reason: GroupSettingsReason): GroupSettingsError =>
      new GroupSettingsError({ field: "members", reason, value: member });
    if (!ENTITY_ID_PATTERN.test(member)) throw fail("format");
    if (domains.length > 0 && !domains.includes(member.split(DOMAIN_SEPARATOR)[0] ?? "")) {
      throw fail("kind");
    }
    if (!exists(member)) throw fail("missing");
    unique.push(member);
  }

  return unique;
}

/** One known field's value, checked; undefined keeps what HA has. */
function knownValue({
  field,
  value,
  form,
  exists,
}: {
  field: GroupFormField & { name: KnownField };
  value: unknown;
  form: GroupForm;
  exists: (entityId: string) => boolean;
}): unknown {
  const setting = KNOWN_FIELDS[field.name];
  const format = (): GroupSettingsError =>
    new GroupSettingsError({ field: setting, reason: "format" });

  if (value === undefined) return currentOf(field);

  switch (field.name) {
    case "entities":
      return membersOf({ value, form, exists });
    case "type":
      if (typeof value !== "string" || !optionsOf(field).includes(value)) throw format();
      return value;
    default:
      // HA takes "yes" for true as well; only real true and false go out
      if (typeof value !== "boolean") throw format();
      return value;
  }
}

/**
 * The fields to send with HA's options dialog: every field of the form, built from the settings (or as
 * HA has it, where the settings leave it out), nothing else. A field HomeAce Studio does not know goes
 * out as HA has it; one HA requires without a value cannot be filled here.
 *
 * @throws GroupSettingsError for the first setting HA must not get.
 */
export function buildGroupOptions({
  form,
  settings,
  exists,
}: BuildGroupOptionsOptions): Record<string, unknown> {
  const options: Record<string, unknown> = {};

  for (const field of form.fields) {
    const name = field.name;
    const value = isKnown(name)
      ? knownValue({
          field: { ...field, name },
          value: Object.hasOwn(settings, KNOWN_FIELDS[name])
            ? settings[KNOWN_FIELDS[name]]
            : undefined,
          form,
          exists,
        })
      : currentOf(field);

    if (value === undefined && field.required) {
      throw new GroupSettingsError({
        field: isKnown(name) ? KNOWN_FIELDS[name] : name,
        reason: "onlyInHa",
      });
    }
    if (value !== undefined) options[name] = value;
  }

  return options;
}

export type BuildGroupCreateOptions = {
  /** HA's form for a new group of one kind. */
  form: GroupForm;
  /** Trimmed, not empty: HA itself checks neither. */
  name: string;
  settings: Record<string, unknown>;
};

/**
 * What a new group is created with first: its name, no members, nothing hidden, and what HA needs at
 * once (the kind of sum of a sensor group). The rest has a default here and is set by the second step,
 * the options dialog, where every kind and version of HA takes all fields.
 *
 * @throws GroupSettingsError for a kind of sum HA does not offer, or a field HA requires that
 *   HomeAce Studio cannot fill.
 */
export function buildGroupCreate({
  form,
  name,
  settings,
}: BuildGroupCreateOptions): Record<string, unknown> {
  const body: Record<string, unknown> = {};

  for (const field of form.fields) {
    switch (field.name) {
      case "name":
        body.name = name;
        break;
      case "entities":
        body.entities = [];
        break;
      case "hide_members":
        body.hide_members = false;
        break;
      case "type":
        // A new group has nothing stored yet: its type must come with the request
        if (settings.type === undefined) {
          throw new GroupSettingsError({ field: KNOWN_FIELDS.type, reason: "format" });
        }
        body.type = knownValue({
          field: { ...field, name: "type" },
          value: settings.type,
          form,
          exists: () => false,
        });
        break;
      default:
        if (field.required && field.default === undefined) {
          throw new GroupSettingsError({ field: field.name, reason: "onlyInHa" });
        }
    }
  }

  return body;
}
