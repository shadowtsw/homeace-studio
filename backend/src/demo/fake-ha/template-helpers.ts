import {
  BINARY_SENSOR_DEVICE_CLASSES,
  NON_NUMERIC_DEVICE_CLASSES,
  SENSOR_DEVICE_CLASSES,
  stateClassesFor,
  unitsFor,
} from "../../core/sensors/sensorClasses";
import { HaRestError } from "../../ha/ha-rest.service";
import { HA_REST_PATH } from "../../ha/ha.constants";
import type { DemoEntity } from "../demo-home";
import { emit, setState, type FakeHaData } from "./data";
import { requireRoom } from "./limits";
import { addEntity, freeEntityId } from "./registry";
import { domainOf, HTTP_BAD_REQUEST, HTTP_NOT_FOUND, slugify, text, type Payload } from "./shared";
import { renderDemoTemplate } from "./templates";

/** The integration behind template helpers. */
export const TEMPLATE_DOMAIN = "template";

/** The kinds HA 2026.12 offers in its menu (`TEMPLATE_TYPES`). */
const TEMPLATE_MENU = [
  "alarm_control_panel",
  "binary_sensor",
  "button",
  "climate",
  "cover",
  "device_tracker",
  "event",
  "fan",
  "image",
  "light",
  "lock",
  "media_player",
  "number",
  "select",
  "sensor",
  "switch",
  "update",
  "vacuum",
  "water_heater",
  "weather",
];
const HTTP_SERVER_ERROR = 500;
const ULID_LENGTH = 26;
const FLOW_ID_PREFIX = "01DEMOTFLOW";
const ENTRY_ID_PREFIX = "01DEMOTEMPLATE";
const SECTION = "additional_options";
const ON = "on";
const OFF = "off";
const UNKNOWN = "unknown";
const UNAVAILABLE = "unavailable";
/** What HA's binary sensor takes as on (`template` → `result_as_boolean`). */
const TRUE_TEXTS = new Set(["true", "yes", "on", "enable"]);

/** A template helper's config entry: its kind and what HA stores as its options. */
export type TemplateEntry = { kind: string; options: Payload };

const notFound = (): HaRestError => new HaRestError(HTTP_NOT_FOUND, "Not Found");
const malformed = (message: string): HaRestError =>
  new HaRestError(HTTP_BAD_REQUEST, `User input malformed: ${message}`);

function flowIdOf(ha: FakeHaData): string {
  return FLOW_ID_PREFIX + String(ha.nextId++).padStart(ULID_LENGTH - FLOW_ID_PREFIX.length, "0");
}

function entryIdOf(ha: FakeHaData): string {
  return ENTRY_ID_PREFIX + String(ha.nextId++).padStart(ULID_LENGTH - ENTRY_ID_PREFIX.length, "0");
}

type Field = { name: string; required: boolean; selector: Payload };

/** The fields of HA's form for a kind, without the name, the device and the section. */
function ownFieldsOf(kind: string): { fields: Field[]; section: Field[] } {
  const availability: Field = { name: "availability", required: false, selector: { template: {} } };

  switch (kind) {
    case "sensor":
      return {
        fields: [
          { name: "state", required: true, selector: { template: {} } },
          { name: "device_class", required: false, selector: { device_class: { domain: kind } } },
          { name: "state_class", required: false, selector: { state_class: {} } },
          { name: "unit_of_measurement", required: false, selector: { unit_of_measurement: {} } },
        ],
        section: [availability],
      };
    case "binary_sensor":
      return {
        fields: [
          { name: "state", required: true, selector: { template: {} } },
          { name: "device_class", required: false, selector: { device_class: { domain: kind } } },
        ],
        section: [
          availability,
          { name: "delay_on", required: false, selector: { duration: {} } },
          { name: "delay_off", required: false, selector: { duration: {} } },
        ],
      };
    case "switch":
      return {
        fields: [
          { name: "value_template", required: false, selector: { template: {} } },
          { name: "turn_on", required: false, selector: { action: {} } },
          { name: "turn_off", required: false, selector: { action: {} } },
        ],
        section: [availability],
      };
    case "button":
      return {
        fields: [{ name: "press", required: false, selector: { action: {} } }],
        section: [availability],
      };
    default:
      return {
        fields: [{ name: "state", required: false, selector: { template: {} } }],
        section: [availability],
      };
  }
}

type OwnFields = { fields: Field[]; section: Field[] };

/**
 * The fields of a kind's options dialog. Like HA before 2026.5 (`binaryDeviceClassOnlyOnCreate`):
 * a binary sensor's dialog has no device class, HA takes it only when the helper is created.
 */
function optionsFieldsOf({ ha, kind }: { ha: FakeHaData; kind: string }): OwnFields {
  const own = ownFieldsOf(kind);
  if (!ha.binaryDeviceClassOnlyOnCreate || kind !== "binary_sensor") return own;

  return { ...own, fields: own.fields.filter((field) => field.name !== "device_class") };
}

/** HA's form of a kind; in the options dialog with what is stored as suggested values. */
function schemaOf({
  kind,
  stored,
  own = ownFieldsOf(kind),
}: {
  kind: string;
  stored?: Payload;
  own?: OwnFields;
}): Payload[] {
  const suggest = (name: string, from: Payload | undefined): Payload =>
    from && name in from ? { description: { suggested_value: from[name] } } : {};
  const { fields, section } = own;
  const storedSection =
    stored?.[SECTION] && typeof stored[SECTION] === "object" ? (stored[SECTION] as Payload) : {};

  return [
    ...(stored ? [] : [{ name: "name", required: true, selector: { text: {} } }]),
    ...fields.map((field) => ({ ...field, ...suggest(field.name, stored) })),
    {
      name: "device_id",
      required: false,
      selector: { device: {} },
      ...suggest("device_id", stored),
    },
    {
      name: SECTION,
      required: false,
      type: "expandable",
      expanded: false,
      schema: section.map((field) => ({ ...field, ...suggest(field.name, storedSection) })),
    },
  ];
}

function formOf({
  flowId,
  handler,
  kind,
  stored,
  own,
}: {
  flowId: string;
  handler: string;
  kind: string;
  stored?: Payload;
  own?: OwnFields;
}): Payload {
  return {
    type: "form",
    flow_id: flowId,
    handler,
    step_id: kind,
    data_schema: schemaOf({ kind, stored, own }),
    errors: null,
    description_placeholders: null,
    last_step: null,
    preview: "template",
  };
}

/** HA's checks of a sensor's unit and state class (`_validate_unit`, `_validate_state_class`). */
function checkSensor(options: Payload): void {
  const deviceClass = typeof options.device_class === "string" ? options.device_class : null;
  const unit = typeof options.unit_of_measurement === "string" ? options.unit_of_measurement : null;
  const units = unitsFor(deviceClass);
  if (deviceClass && !NON_NUMERIC_DEVICE_CLASSES.includes(deviceClass) && units) {
    if (!units.includes(unit)) {
      throw malformed(`'${unit}' is not a valid unit for device class '${deviceClass}'`);
    }
  }
  const stateClass = typeof options.state_class === "string" ? options.state_class : null;
  if (stateClass && deviceClass && !stateClassesFor(deviceClass).includes(stateClass as never)) {
    throw malformed(`'${stateClass}' is not a valid state class for device class '${deviceClass}'`);
  }
}

/** What HA stores from a submitted form: the form's fields only, like HA's schema. */
function optionsFrom({
  kind,
  body,
  own = ownFieldsOf(kind),
}: {
  kind: string;
  body: Payload;
  own?: OwnFields;
}): Payload {
  const { fields, section } = own;
  const options: Payload = { template_type: kind };

  for (const field of [...fields, { name: "device_id", required: false, selector: {} }]) {
    const value = body[field.name];
    if (value === undefined) {
      if (field.required) {
        throw new HaRestError(HTTP_BAD_REQUEST, "Schema validation failed", {
          [field.name]: "required",
        });
      }
      continue;
    }
    if (field.name === "device_class") {
      const known: readonly string[] =
        kind === "sensor" ? SENSOR_DEVICE_CLASSES : BINARY_SENSOR_DEVICE_CLASSES;
      if (!known.includes(text(value))) throw malformed(`unknown device class ${text(value)}`);
    }
    options[field.name] = value;
  }
  const extra = body[SECTION];
  if (extra && typeof extra === "object") {
    const names = new Set(section.map((field) => field.name));
    const kept = Object.fromEntries(
      Object.entries(extra as Payload).filter(([name]) => names.has(name)),
    );
    if (Object.keys(kept).length > 0) options[SECTION] = kept;
  }
  if (kind === "sensor") checkSensor(options);

  return options;
}

/** The state of a template helper from its template, worked out by the demo's small reader. */
function stateOf({ ha, entry }: { ha: FakeHaData; entry: TemplateEntry }): string {
  const template = text(
    entry.kind === "switch" ? entry.options.value_template : entry.options.state,
  );
  if (!template) return entry.kind === "button" ? UNKNOWN : OFF;

  const rendered = renderDemoTemplate({ template, states: ha.states });
  if ("error" in rendered) return UNAVAILABLE;

  const result = rendered.result;
  // The reader gives texts, numbers, true/false or null; anything else is no state
  const shown =
    typeof result === "string" || typeof result === "number" || typeof result === "boolean"
      ? String(result)
      : null;
  if (entry.kind === "sensor") return shown ?? UNKNOWN;
  if (typeof result === "number") return result > 0 ? ON : OFF;

  return TRUE_TEXTS.has((shown ?? "").toLowerCase()) ? ON : OFF;
}

function entityOf({ ha, entryId }: { ha: FakeHaData; entryId: string }): string | undefined {
  return [...ha.registry.values()].find((entry) => entry.config_entry_id === entryId)?.entity_id;
}

function attributesOf(entry: TemplateEntry): Payload {
  const attributes: Payload = {};
  for (const name of ["device_class", "state_class", "unit_of_measurement"]) {
    if (typeof entry.options[name] === "string") attributes[name] = entry.options[name];
  }
  return attributes;
}

function applyOptions({
  ha,
  entryId,
  entry,
}: {
  ha: FakeHaData;
  entryId: string;
  entry: TemplateEntry;
}): void {
  const entityId = entityOf({ ha, entryId });
  if (!entityId) return;

  // Like HA: the registry keeps the device class the helper has (`original_device_class`)
  const registered = ha.registry.get(entityId);
  if (registered) {
    const deviceClass = entry.options.device_class;
    registered.original_device_class = typeof deviceClass === "string" ? deviceClass : null;
  }

  const friendlyName = ha.states.get(entityId)?.attributes.friendly_name;
  setState({
    ha,
    entityId,
    value: stateOf({ ha, entry }),
    attributes: {
      ...attributesOf(entry),
      ...(typeof friendlyName === "string" ? { friendly_name: friendlyName } : {}),
    },
  });
}

/** A template helper of the demo home: its config entry and options. */
export function seedTemplate({ ha, entity }: { ha: FakeHaData; entity: DemoEntity }): void {
  const entryId = entity.configEntryId;
  if (entity.platform !== TEMPLATE_DOMAIN || !entryId || ha.templateEntries.has(entryId)) return;

  const kind = domainOf(entity.entityId);
  ha.templateEntries.set(entryId, {
    kind,
    options: { template_type: kind, ...structuredClone(entity.templateOptions ?? {}) },
  });
  if (!ha.configEntries.some((item) => item.entry_id === entryId)) {
    ha.configEntries.push({ entry_id: entryId, domain: TEMPLATE_DOMAIN, title: entity.name });
  }
}

/** Whether a dialog request belongs to a template helper (a new one, or a flow or entry of one). */
export function isTemplateRequest({
  ha,
  path,
  body,
}: {
  ha: FakeHaData;
  path: string;
  body: Payload;
}): boolean {
  if (path === HA_REST_PATH.configEntryFlow) return body.handler === TEMPLATE_DOMAIN;
  if (path === HA_REST_PATH.configEntryOptionsFlow)
    return ha.templateEntries.has(text(body.handler));

  const flowId = path.slice(path.lastIndexOf("/") + 1);
  return ha.groupFlows.get(flowId)?.integration === TEMPLATE_DOMAIN;
}

/** `POST config/config_entries/flow` with handler "template" and its steps. */
function postCreate({ ha, path, body }: { ha: FakeHaData; path: string; body: Payload }): Payload {
  if (path === HA_REST_PATH.configEntryFlow) {
    requireRoom({ ha, kind: "openGroupDialogs" });
    const flowId = flowIdOf(ha);
    ha.groupFlows.set(flowId, { mode: "create", integration: TEMPLATE_DOMAIN });
    return {
      type: "menu",
      flow_id: flowId,
      handler: TEMPLATE_DOMAIN,
      step_id: "user",
      menu_options: TEMPLATE_MENU,
      description_placeholders: null,
    };
  }

  const flowId = path.slice(HA_REST_PATH.configEntryFlow.length + 1);
  const flow = ha.groupFlows.get(flowId);
  if (flow?.mode !== "create") throw notFound();

  if (!flow.kind) {
    const kind = text(body.next_step_id);
    if (!TEMPLATE_MENU.includes(kind)) throw new HaRestError(HTTP_BAD_REQUEST, "Invalid step");
    flow.kind = kind;
    return formOf({ flowId, handler: TEMPLATE_DOMAIN, kind });
  }

  const name = text(body.name).trim();
  if (!name) {
    throw new HaRestError(HTTP_BAD_REQUEST, "Schema validation failed", { name: "required" });
  }

  requireRoom({ ha, kind: "entries" });
  const kind = flow.kind;
  const entry: TemplateEntry = { kind, options: optionsFrom({ kind, body }) };
  entry.options.name = name;
  const entryId = entryIdOf(ha);
  const entityId = freeEntityId({ ha, domain: kind, objectId: slugify(name) });

  ha.groupFlows.delete(flowId);
  ha.templateEntries.set(entryId, entry);
  ha.configEntries.push({ entry_id: entryId, domain: TEMPLATE_DOMAIN, title: name });
  addEntity({
    ha,
    entity: {
      entityId,
      name,
      state: UNKNOWN,
      platform: TEMPLATE_DOMAIN,
      uniqueId: entryId,
      configEntryId: entryId,
    },
  });
  applyOptions({ ha, entryId, entry });
  emit({
    ha,
    eventType: "entity_registry_updated",
    data: { action: "create", entity_id: entityId },
  });

  return {
    type: "create_entry",
    flow_id: flowId,
    handler: TEMPLATE_DOMAIN,
    title: name,
    description: null,
    result: { entry_id: entryId, domain: TEMPLATE_DOMAIN, title: name },
  };
}

/** `POST config/config_entries/options/flow` of a template helper: stored options, then new ones. */
function postOptions({ ha, path, body }: { ha: FakeHaData; path: string; body: Payload }): Payload {
  if (path === HA_REST_PATH.configEntryOptionsFlow) {
    const entryId = text(body.handler);
    const entry = ha.templateEntries.get(entryId);
    if (!entry) throw new HaRestError(HTTP_SERVER_ERROR, "Internal Server Error");

    requireRoom({ ha, kind: "openGroupDialogs" });
    const flowId = flowIdOf(ha);
    ha.groupFlows.set(flowId, {
      mode: "options",
      kind: entry.kind,
      entryId,
      integration: TEMPLATE_DOMAIN,
    });
    const own = optionsFieldsOf({ ha, kind: entry.kind });
    return formOf({ flowId, handler: entryId, kind: entry.kind, stored: entry.options, own });
  }

  const flowId = path.slice(HA_REST_PATH.configEntryOptionsFlow.length + 1);
  const flow = ha.groupFlows.get(flowId);
  const entry = flow?.entryId ? ha.templateEntries.get(flow.entryId) : undefined;
  if (flow?.mode !== "options" || !flow.entryId || !entry) throw notFound();

  // Like HA: what the form leaves out is gone; what it has no field for (the name, a device class
  // before HA 2026.5) stays as stored
  const own = optionsFieldsOf({ ha, kind: entry.kind });
  const options = optionsFrom({ kind: entry.kind, body, own });
  const inForm = new Set([...own.fields.map((field) => field.name), "device_id", SECTION]);
  for (const [name, value] of Object.entries(entry.options)) {
    if (!inForm.has(name) && !Object.hasOwn(options, name)) options[name] = value;
  }
  ha.groupFlows.delete(flowId);
  entry.options = options;
  applyOptions({ ha, entryId: flow.entryId, entry });

  return {
    type: "create_entry",
    flow_id: flowId,
    handler: flow.entryId,
    title: "",
    description: null,
    result: true,
  };
}

export function postTemplateFlow({
  ha,
  path,
  body,
}: {
  ha: FakeHaData;
  path: string;
  body: Payload;
}): Payload {
  if (path.startsWith(HA_REST_PATH.configEntryOptionsFlow)) return postOptions({ ha, path, body });
  return postCreate({ ha, path, body });
}
