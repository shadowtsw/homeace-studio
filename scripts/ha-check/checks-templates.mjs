// Checks for formulas and template helpers (0.17 #7 and K4): "Ergebnis jetzt" asks HA's own
// render_template and only reads; template helpers are written through HA's config entry dialogs like
// group helpers (the rows "Templates" and "Writing config entries (template helpers)" of
// docs/ha-compatibility.md).

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";
import { isOlderThan, SINCE } from "./older-ha.mjs";

const TEMPLATE_DOMAIN = "template";
const OPTIONS_FLOW = "/api/config/config_entries/options/flow";
const NAME = {
  sensor: "Check template sensor",
  binary: "Check template binary",
  locked: "Check template device class",
};

export const TEMPLATE_CHECKS = [
  {
    area: "Templates",
    name: "formula: „Ergebnis jetzt“ from HA, with what it watches; a broken one is an error, nothing is written",
    run: checkRender,
  },
  {
    area: "Writing config entries (template helpers)",
    name: "template helper: HA's words for the form in German",
    run: checkWords,
  },
  {
    area: "Writing config entries (template helpers)",
    name: "template helper: create a sensor (power, W, measurement), read back, HA computes it",
    run: checkCreate,
  },
  {
    area: "Writing config entries (template helpers)",
    name: "template helper: change the unit; a unit the class does not take is refused before HA",
    run: checkChange,
  },
  {
    area: "Writing config entries (template helpers)",
    name: "template helper: saving the formula keeps a binary sensor's device class; changing the class is refused before HA 2026.5 and taken from it on",
    run: checkBinaryDeviceClass,
  },
  {
    area: "Writing config entries (template helpers)",
    name: "template helper: a binary sensor, its copy, and deleting both; no dialog left open",
    run: checkBinaryCopyDelete,
  },
];

async function registryOf(context, entityId) {
  const registry = await context.socket.call("config/entity_registry/list");
  return registry.find((entry) => entry.entity_id === entityId);
}

/** What HA has stored for a template helper, read through its own options dialog (closed again). */
async function storedOptions(context, entityId) {
  const entryId = (await registryOf(context, entityId))?.config_entry_id;
  const form = await context.haRest("POST", OPTIONS_FLOW, { handler: entryId });
  await context.haRest("DELETE", `${OPTIONS_FLOW}/${form.flow_id}`);

  return Object.fromEntries(
    form.data_schema
      .filter((field) => field.name)
      .map((field) => [field.name, field.description?.suggested_value ?? field.default]),
  );
}

async function checkRender(context) {
  const [light] = context.lights;
  assert(light, "a light is needed");
  const states = await context.haRest("GET", "/api/states");
  const before = states.length;

  const answer = await context.app.ok("POST", "/api/templates/render", {
    template: `{{ states('${light}') }}`,
  });
  assert(typeof answer.result === "string" && answer.result !== "", JSON.stringify(answer));
  assert(answer.entities?.includes(light), `watched: ${JSON.stringify(answer.entities)}`);

  const broken = await context.app.ok("POST", "/api/templates/render", { template: "{{ 1 + }}" });
  assert(typeof broken.error === "string" && broken.error !== "", JSON.stringify(broken));
  const after = (await context.haRest("GET", "/api/states")).length;
  assert(after === before, `states ${before} → ${after}`);

  return `${light} → ${answer.result}; a broken formula → "${broken.error.slice(0, 50)}"`;
}

async function checkWords(context) {
  const words = await context.app.ok("GET", "/api/helpers/templates/words?lang=de");

  assert(words.fields.state === "Zustand", `state: ${words.fields.state}`);
  assert(words.kinds.sensor && words.kinds.binary_sensor, JSON.stringify(words.kinds));
  assert(words.deviceClasses.sensor.power, "no word for the device class power");
  assert(words.stateClasses.measurement, "no word for the state class measurement");

  return `Zustand, ${words.kinds.binary_sensor}, ${words.deviceClasses.sensor.power}, ${words.stateClasses.measurement}`;
}

async function checkCreate(context) {
  const [light] = context.lights;
  const { entityId } = await context.app.ok("POST", "/api/helpers/templates", {
    kind: "sensor",
    name: NAME.sensor,
    categoryPath: null,
    settings: {
      state: `{{ 40 if is_state('${light}', 'on') else 10 }}`,
      deviceClass: "power",
      stateClass: "measurement",
      unit: "W",
    },
  });
  await sleep(TIMING.settleMs);

  const view = await context.app.ok("GET", `/api/helpers/${entityId}/template`);
  const options = await storedOptions(context, entityId);
  const state = await context.haRest("GET", `/api/states/${entityId}`);
  const entries = await context.app.ok("GET", "/api/entries");
  const entry = entries.find((item) => item.entityId === entityId);

  assert(view.kind === "sensor" && view.isEditable && view.settings.unit === "W", JSON.stringify(view));
  assert(options.unit_of_measurement === "W" && options.device_class === "power", JSON.stringify(options));
  assert(["10", "40"].includes(state.state), `state ${state.state}`);
  assert(entry?.isTemplateHelper === true && entry.haPage === "/config/helpers", JSON.stringify(entry));
  context.shared.templateSensor = entityId;

  return `${entityId} = ${state.state} ${state.attributes.unit_of_measurement}`;
}

async function checkChange(context) {
  const entityId = context.shared.templateSensor;
  assert(entityId, "no sensor from the check before");

  const saved = await context.app.ok("PUT", `/api/helpers/${entityId}/template`, { settings: { unit: "kW" } });
  await sleep(TIMING.settleMs);
  const options = await storedOptions(context, entityId);
  assert(saved.settings.unit === "kW" && options.unit_of_measurement === "kW", JSON.stringify(options));

  const refused = await context.app.request("PUT", `/api/helpers/${entityId}/template`, {
    settings: { unit: "°C" },
  });
  assert(refused.status === 400 && refused.message === "HELPER_SETTINGS_INVALID", JSON.stringify(refused));
  const after = await storedOptions(context, entityId);
  assert(after.unit_of_measurement === "kW", `HA has ${after.unit_of_measurement}`);

  return `W → kW in HA; °C refused (${refused.data?.params?.reason})`;
}

async function checkBinaryDeviceClass(context) {
  const { version } = await context.socket.call("get_config");
  const isLocked = isOlderThan(version, SINCE.binaryDeviceClassOptions);
  const { entityId } = await context.app.ok("POST", "/api/helpers/templates", {
    kind: "binary_sensor",
    name: NAME.locked,
    categoryPath: null,
    settings: { state: "{{ 3 < 15 }}", deviceClass: "cold" },
  });
  await sleep(TIMING.settleMs);
  const deviceClassInHa = async () =>
    (await context.haRest("GET", `/api/states/${entityId}`)).attributes.device_class;

  const view = await context.app.ok("GET", `/api/helpers/${entityId}/template`);
  assert(view.settings.deviceClass === "cold", `read: ${JSON.stringify(view.settings)}`);
  const expected = isLocked ? ["deviceClass"] : [];
  assert(
    JSON.stringify(view.lockedSettings) === JSON.stringify(expected),
    `locked on HA ${version}: ${JSON.stringify(view.lockedSettings)}`,
  );

  const saved = await context.app.ok("PUT", `/api/helpers/${entityId}/template`, {
    settings: { state: "{{ 4 < 15 }}" },
  });
  await sleep(TIMING.settleMs);
  assert(saved.settings.state === "{{ 4 < 15 }}", JSON.stringify(saved.settings));
  assert((await deviceClassInHa()) === "cold", `after the formula: ${await deviceClassInHa()}`);

  const changed = await context.app.request("PUT", `/api/helpers/${entityId}/template`, {
    settings: { deviceClass: "heat" },
  });
  await sleep(TIMING.settleMs);
  const after = await deviceClassInHa();
  if (isLocked) {
    assert(
      changed.status === 400 && changed.message === "TEMPLATE_SETTING_LOCKED",
      JSON.stringify(changed),
    );
    assert(after === "cold", `HA has ${after}`);
  } else {
    assert(changed.status === 200 && changed.data?.settings?.deviceClass === "heat", JSON.stringify(changed));
    assert(after === "heat", `HA has ${after}`);
  }
  await context.app.ok("DELETE", `/api/helpers/${entityId}`);

  return `HA ${version}: formula saved, cold kept; heat ${isLocked ? "refused (locked)" : "taken"}`;
}

async function checkBinaryCopyDelete(context) {
  const { entityId } = await context.app.ok("POST", "/api/helpers/templates", {
    kind: "binary_sensor",
    name: NAME.binary,
    categoryPath: null,
    settings: { state: "{{ 3 < 15 }}", deviceClass: "cold" },
  });
  await sleep(TIMING.settleMs);
  const state = await context.haRest("GET", `/api/states/${entityId}`);
  assert(state.state === "on", `state ${state.state}`);

  const copy = await context.app.ok("POST", `/api/entries/${entityId}/duplicate`, {
    name: `${NAME.binary} (Kopie)`,
  });
  const copied = await context.app.ok("GET", `/api/helpers/${copy.entityId}/template`);
  assert(copied.settings.state === "{{ 3 < 15 }}" && copied.settings.deviceClass === "cold", JSON.stringify(copied));

  const made = [entityId, copy.entityId, context.shared.templateSensor].filter(Boolean);
  for (const id of made) await context.app.ok("DELETE", `/api/helpers/${id}`);
  await sleep(TIMING.settleMs);

  const left = await context.socket.call("config_entries/get", { domain: TEMPLATE_DOMAIN });
  const ours = left.filter((entry) => Object.values(NAME).some((name) => entry.title.startsWith(name)));
  assert(ours.length === 0, `left in HA: ${ours.map((entry) => entry.title).join(", ")}`);
  const flows = await context.socket.call("config_entries/flow/progress");
  assert(!flows.some((flow) => flow.handler === TEMPLATE_DOMAIN), "a template dialog stayed open");

  return `${entityId} on, copy ${copy.entityId}; ${made.length} deleted`;
}
