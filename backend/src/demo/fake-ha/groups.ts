import { HaRestError } from "../../ha/ha-rest.service";
import { HA_REST_PATH } from "../../ha/ha.constants";
import type { DemoEntity } from "../demo-home";
import { emit, setState, type FakeHaData } from "./data";
import { addEntity, freeEntityId, removeEntity } from "./registry";
import { requireRoom } from "./limits";
import { domainOf, HTTP_BAD_REQUEST, HTTP_NOT_FOUND, slugify, text, type Payload } from "./shared";
import { deleteSwitchAsPath, isSwitchAsRequest, postSwitchAsFlow } from "./switch-as";
import { isTemplateRequest, postTemplateFlow } from "./template-helpers";

/** The integration behind group helpers. */
export const GROUP_DOMAIN = "group";

/** The kinds HA 2026.12 offers in its menu, with the kinds of members each takes. */
const MEMBER_DOMAINS: Record<string, string[]> = {
  binary_sensor: ["binary_sensor"],
  button: ["button", "input_button"],
  calendar: ["calendar"],
  cover: ["cover"],
  event: ["event"],
  fan: ["fan"],
  light: ["light"],
  lock: ["lock"],
  media_player: ["media_player"],
  notify: ["notify"],
  sensor: ["sensor", "number", "input_number"],
  switch: ["switch"],
  valve: ["valve"],
};
/** Kinds with "all members on"; only these have the field. */
const ALL_KINDS: ReadonlySet<string> = new Set(["binary_sensor", "light", "switch"]);
/** In the order of HA's form (`_STATISTIC_MEASURES`). */
const SENSOR_TYPES = [
  "last",
  "first_available",
  "max",
  "mean",
  "median",
  "min",
  "product",
  "range",
  "stdev",
  "sum",
];
const HTTP_SERVER_ERROR = 500;
/** HA's flow and entry IDs are ULIDs: 26 letters and digits. */
const ULID_LENGTH = 26;
const FLOW_ID_PREFIX = "01DEMOFLOW";
const ENTRY_ID_PREFIX = "01DEMOGROUP";
const ON = "on";
const OFF = "off";
const UNKNOWN = "unknown";

/** A dialog HA keeps open until it is finished or closed, like HA. */
export type GroupFlow = {
  mode: "create" | "options";
  /** Set for the dialogs of template helpers (template-helpers.ts); group helpers leave it out. */
  integration?: "template";
  /** Chosen in the menu (create) or the group's own (options). */
  kind?: string;
  entryId?: string;
};

/** A group helper's config entry: its kind and what HA stores as its options. */
export type GroupEntry = { kind: string; options: Payload };

const notFound = (): HaRestError => new HaRestError(HTTP_NOT_FOUND, "Not Found");

function flowIdOf(ha: FakeHaData): string {
  return FLOW_ID_PREFIX + String(ha.nextId++).padStart(ULID_LENGTH - FLOW_ID_PREFIX.length, "0");
}

function entryIdOf(ha: FakeHaData): string {
  return ENTRY_ID_PREFIX + String(ha.nextId++).padStart(ULID_LENGTH - ENTRY_ID_PREFIX.length, "0");
}

/** HA's form of a kind: in the options dialog with what is stored as suggested values. */
function schemaOf({ kind, stored }: { kind: string; stored?: Payload }): Payload[] {
  const suggest = (name: string): Payload =>
    stored && name in stored ? { description: { suggested_value: stored[name] } } : {};
  const fields: Payload[] = [];

  if (!stored) fields.push({ name: "name", required: true, selector: { text: {} } });
  fields.push({
    name: "entities",
    required: true,
    ...suggest("entities"),
    selector: { entity: { domain: MEMBER_DOMAINS[kind], multiple: true, reorder: true } },
  });
  fields.push({
    name: "hide_members",
    required: true,
    default: false,
    ...suggest("hide_members"),
    selector: { boolean: {} },
  });
  if (ALL_KINDS.has(kind)) {
    fields.push({
      name: "all",
      required: true,
      default: false,
      ...suggest("all"),
      selector: { boolean: {} },
    });
  }
  if (kind === "sensor") {
    fields.push({
      name: "type",
      required: true,
      ...suggest("type"),
      selector: { select: { options: SENSOR_TYPES, translation_key: "type" } },
    });
    if (stored) {
      fields.push({
        name: "ignore_non_numeric",
        required: true,
        default: false,
        ...suggest("ignore_non_numeric"),
        selector: { boolean: {} },
      });
    }
  }

  return fields;
}

function formOf({
  flowId,
  handler,
  kind,
  stored,
}: {
  flowId: string;
  handler: string;
  kind: string;
  stored?: Payload;
}): Payload {
  return {
    type: "form",
    flow_id: flowId,
    handler,
    step_id: kind,
    data_schema: schemaOf({ kind, stored }),
    errors: null,
    description_placeholders: null,
    last_step: null,
    preview: "group",
  };
}

/**
 * What HA stores from a submitted form: every field of the form, the default for one left out.
 * Like HA it takes any text as a member; only the shape is checked.
 */
function optionsFrom({ kind, body }: { kind: string; body: Payload }): Payload {
  const options: Payload = {};

  for (const field of schemaOf({ kind, stored: {} })) {
    const name = String(field.name);
    const value = body[name] ?? field.default;

    if (value === undefined) {
      throw new HaRestError(HTTP_BAD_REQUEST, "Schema validation failed", { [name]: "required" });
    }
    const isList = name === "entities";
    let isValid = typeof value === "boolean";
    if (isList) isValid = Array.isArray(value) && value.every((item) => typeof item === "string");
    else if (name === "type") isValid = SENSOR_TYPES.includes(text(value));
    if (!isValid) {
      throw new HaRestError(HTTP_BAD_REQUEST, "Schema validation failed", { [name]: "invalid" });
    }
    options[name] = value;
  }

  return options;
}

/** The group's state from its members', roughly like HA. */
function stateOf({ ha, entry }: { ha: FakeHaData; entry: GroupEntry }): string {
  const members = (entry.options.entities as string[]).flatMap((id) => {
    const state = ha.states.get(id)?.state;
    return state === undefined ? [] : [state];
  });
  if (members.length === 0) return UNKNOWN;

  if (entry.kind === "sensor") {
    const numbers = members.map(Number).filter((value) => Number.isFinite(value));
    if (numbers.length === 0) return UNKNOWN;
    const sum = numbers.reduce((total, value) => total + value, 0);
    return String(entry.options.type === "mean" ? sum / numbers.length : sum);
  }
  if (!ALL_KINDS.has(entry.kind) && entry.kind !== "fan") return UNKNOWN;

  const isOn =
    entry.options.all === true
      ? members.every((state) => state === ON)
      : members.some((state) => state === ON);
  return isOn ? ON : OFF;
}

/** Like HA on every save: every member hidden by the integration, or shown, by "hide members". */
function hideMembers({
  ha,
  members,
  hide,
}: {
  ha: FakeHaData;
  members: unknown;
  hide: boolean;
}): void {
  for (const member of Array.isArray(members) ? members : []) {
    const entry = ha.registry.get(String(member));
    if (!entry) continue;

    entry.hidden_by = hide ? "integration" : null;
    emit({
      ha,
      eventType: "entity_registry_updated",
      data: {
        action: "update",
        entity_id: entry.entity_id,
        changes: { hidden_by: entry.hidden_by },
      },
    });
  }
}

function entityOf({ ha, entryId }: { ha: FakeHaData; entryId: string }): string | undefined {
  return [...ha.registry.values()].find((entry) => entry.config_entry_id === entryId)?.entity_id;
}

function applyOptions({
  ha,
  entryId,
  entry,
}: {
  ha: FakeHaData;
  entryId: string;
  entry: GroupEntry;
}): void {
  const entityId = entityOf({ ha, entryId });
  if (!entityId) return;

  setState({
    ha,
    entityId,
    value: stateOf({ ha, entry }),
    attributes: { entity_id: structuredClone(entry.options.entities) },
  });
}

/** A group helper of the demo home: its config entry and options, from the entity's members. */
export function seedGroup({ ha, entity }: { ha: FakeHaData; entity: DemoEntity }): void {
  const entryId = entity.configEntryId;
  if (entity.platform !== GROUP_DOMAIN || !entryId || ha.groupEntries.has(entryId)) return;

  const kind = domainOf(entity.entityId);
  const members = entity.attributes?.entity_id;
  ha.groupEntries.set(entryId, {
    kind,
    options: {
      entities: Array.isArray(members) ? structuredClone(members) : [],
      hide_members: false,
      ...(ALL_KINDS.has(kind) ? { all: false } : {}),
      ...entity.groupOptions,
    },
  });
  if (!ha.configEntries.some((item) => item.entry_id === entryId)) {
    ha.configEntries.push({ entry_id: entryId, domain: GROUP_DOMAIN, title: entity.name });
  }
}

/** `POST config/config_entries/flow` and its steps: the menu of kinds, the form, the new entry. */
function postCreate({ ha, path, body }: { ha: FakeHaData; path: string; body: Payload }): Payload {
  if (path === HA_REST_PATH.configEntryFlow) {
    // Other integrations' dialogs are not part of the demo
    if (body.handler !== GROUP_DOMAIN)
      throw new HaRestError(HTTP_BAD_REQUEST, "Invalid handler specified");

    requireRoom({ ha, kind: "openGroupDialogs" });
    const flowId = flowIdOf(ha);
    ha.groupFlows.set(flowId, { mode: "create" });
    return {
      type: "menu",
      flow_id: flowId,
      handler: GROUP_DOMAIN,
      step_id: "user",
      menu_options: Object.keys(MEMBER_DOMAINS),
      description_placeholders: null,
    };
  }

  const flowId = path.slice(HA_REST_PATH.configEntryFlow.length + 1);
  const flow = ha.groupFlows.get(flowId);
  if (flow?.mode !== "create") throw notFound();

  if (!flow.kind) {
    const kind = text(body.next_step_id);
    if (!MEMBER_DOMAINS[kind]) throw new HaRestError(HTTP_BAD_REQUEST, "Invalid step");
    flow.kind = kind;
    return formOf({ flowId, handler: GROUP_DOMAIN, kind });
  }

  const name = text(body.name).trim();
  if (!name)
    throw new HaRestError(HTTP_BAD_REQUEST, "Schema validation failed", { name: "required" });

  requireRoom({ ha, kind: "entries" });
  const kind = flow.kind;
  const entryId = entryIdOf(ha);
  const entry: GroupEntry = { kind, options: optionsFrom({ kind, body }) };
  const entityId = freeEntityId({ ha, domain: kind, objectId: slugify(name) });

  ha.groupFlows.delete(flowId);
  ha.groupEntries.set(entryId, entry);
  ha.configEntries.push({ entry_id: entryId, domain: GROUP_DOMAIN, title: name });
  addEntity({
    ha,
    entity: {
      entityId,
      name,
      state: UNKNOWN,
      platform: GROUP_DOMAIN,
      uniqueId: entryId,
      configEntryId: entryId,
      attributes: { entity_id: structuredClone(entry.options.entities) },
    },
  });
  applyOptions({ ha, entryId, entry });
  if (entry.options.hide_members === true)
    hideMembers({ ha, members: entry.options.entities, hide: true });
  emit({
    ha,
    eventType: "entity_registry_updated",
    data: { action: "create", entity_id: entityId },
  });

  return {
    type: "create_entry",
    flow_id: flowId,
    handler: GROUP_DOMAIN,
    title: name,
    description: null,
    result: { entry_id: entryId, domain: GROUP_DOMAIN, title: name },
  };
}

/** `POST config/config_entries/options/flow` and its step: the stored options, then the new ones. */
function postOptions({ ha, path, body }: { ha: FakeHaData; path: string; body: Payload }): Payload {
  if (path === HA_REST_PATH.configEntryOptionsFlow) {
    const entryId = text(body.handler);
    const entry = ha.groupEntries.get(entryId);
    // HA answers an entry that is gone (or has no options) with a server error
    if (!entry) throw new HaRestError(HTTP_SERVER_ERROR, "Internal Server Error");

    requireRoom({ ha, kind: "openGroupDialogs" });
    const flowId = flowIdOf(ha);
    ha.groupFlows.set(flowId, { mode: "options", kind: entry.kind, entryId });
    return formOf({ flowId, handler: entryId, kind: entry.kind, stored: entry.options });
  }

  const flowId = path.slice(HA_REST_PATH.configEntryOptionsFlow.length + 1);
  const flow = ha.groupFlows.get(flowId);
  const entry = flow?.entryId ? ha.groupEntries.get(flow.entryId) : undefined;
  if (flow?.mode !== "options" || !flow.entryId || !entry) throw notFound();

  const options = optionsFrom({ kind: entry.kind, body });
  ha.groupFlows.delete(flowId);
  entry.options = options;
  applyOptions({ ha, entryId: flow.entryId, entry });
  hideMembers({ ha, members: options.entities, hide: options.hide_members === true });

  return {
    type: "create_entry",
    flow_id: flowId,
    handler: flow.entryId,
    title: "",
    description: null,
    result: true,
  };
}

/** Whether a REST path belongs to the config entry dialogs (or entries) the demo answers. */
export function isConfigEntryPath(path: string): boolean {
  return (
    path.startsWith(HA_REST_PATH.configEntryFlow) ||
    path.startsWith(HA_REST_PATH.configEntryOptionsFlow) ||
    path.startsWith(HA_REST_PATH.configEntry)
  );
}

export function postConfigEntryFlow({
  ha,
  path,
  body,
}: {
  ha: FakeHaData;
  path: string;
  body: unknown;
}): Payload {
  const payload = body && typeof body === "object" ? (body as Payload) : {};

  if (isSwitchAsRequest({ ha, path, body: payload }))
    return postSwitchAsFlow({ ha, path, body: payload });
  if (isTemplateRequest({ ha, path, body: payload }))
    return postTemplateFlow({ ha, path, body: payload });

  if (path.startsWith(HA_REST_PATH.configEntryOptionsFlow))
    return postOptions({ ha, path, body: payload });
  if (path.startsWith(HA_REST_PATH.configEntryFlow)) return postCreate({ ha, path, body: payload });
  throw notFound();
}

/** Closes a dialog, or deletes a config entry with its entities; unknown ones answer 404 like HA. */
export function deleteConfigEntryPath({ ha, path }: { ha: FakeHaData; path: string }): void {
  if (deleteSwitchAsPath({ ha, path })) return;

  for (const base of [HA_REST_PATH.configEntryOptionsFlow, HA_REST_PATH.configEntryFlow]) {
    if (!path.startsWith(base + "/")) continue;
    if (!ha.groupFlows.delete(path.slice(base.length + 1))) throw notFound();
    return;
  }

  const entryId = path.slice(HA_REST_PATH.configEntry.length + 1);
  const index = ha.configEntries.findIndex((item) => item.entry_id === entryId);
  if (!path.startsWith(HA_REST_PATH.configEntry + "/") || index < 0) throw notFound();

  const group = ha.groupEntries.get(entryId);
  ha.configEntries.splice(index, 1);
  ha.groupEntries.delete(entryId);
  ha.templateEntries.delete(entryId);
  for (const entry of [...ha.registry.values()].filter(
    (item) => item.config_entry_id === entryId,
  )) {
    removeEntity({ ha, entityId: entry.entity_id });
  }
  // Like HA: members the group hid are shown again
  if (group?.options.hide_members === true) {
    const members = (group.options.entities as string[]).filter(
      (member) => ha.registry.get(member)?.hidden_by === "integration",
    );
    hideMembers({ ha, members, hide: false });
  }
}
